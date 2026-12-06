// @vitest-environment happy-dom
import assert from "node:assert/strict";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildNetwork,
  growthSchedule,
  NETWORK_MOTION,
  NETWORK_DEFAULTS,
  zoomStops,
} from "../lib/knowledgeGraph";
import { illustrationSites, ILLUSTRATIONS, type NetworkScene } from "../lib/networkIllustrations";
import { AuthNetwork } from "./AuthNetwork";

const options = {
  width: 600,
  height: 480,
  spacing: 24,
  frame: { x: 24, y: 60, width: 552, height: 400 },
};
const initialScene: NetworkScene = { illustrationId: "fish", seed: 38, mirror: false };
const nextIllustration: NetworkScene = { illustrationId: "cat", seed: 38, mirror: false };

function networkFor(scene = initialScene) {
  const illustration = ILLUSTRATIONS.find(({ id }) => id === scene.illustrationId);
  assert(illustration);
  return buildNetwork(illustrationSites(illustration, { ...options, mirror: scene.mirror }), {
    ...options,
    seed: scene.seed,
  });
}

function mount(props?: Parameters<typeof AuthNetwork>[0]) {
  const container = document.createElement("div");
  render(<AuthNetwork {...props} />, container);
  return container;
}

function time(element: SVGElement): number {
  const delay = element.style.getPropertyValue("--d");
  expect(delay).toMatch(/^\d+(\.\d+)?s$/);
  return Number.parseFloat(delay);
}

function position(element: Element) {
  return `${element.getAttribute("cx")},${element.getAttribute("cy")}`;
}

const nodePositions = (container: Element) =>
  [...container.querySelectorAll(".auth-network-node")].map(position);

function animationEnd(animationName: string) {
  return new AnimationEvent("animationend", { animationName, bubbles: true });
}

afterEach(() => vi.restoreAllMocks());

describe("AuthNetwork", () => {
  it("renders one decorative SVG and no canvas with the default options", () => {
    const container = mount();
    const root = container.querySelector(".auth-network");
    expect(root?.getAttribute("aria-hidden")).toBe("true");
    expect(root?.querySelectorAll("svg")).toHaveLength(1);
    const svg = root?.querySelector("svg");
    expect(svg?.namespaceURI).toBe("http://www.w3.org/2000/svg");
    expect(svg?.getAttribute("viewBox")).toBe(
      `0 0 ${NETWORK_DEFAULTS.width} ${NETWORK_DEFAULTS.height}`,
    );
    expect(svg?.getAttribute("preserveAspectRatio")).toBe("xMidYMid meet");
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("paints lattice dots first and network nodes above the edges", () => {
    const container = mount({ options, initialScene });
    const svg = container.querySelector("svg");
    assert(svg);
    expect(svg.getAttribute("viewBox")).toBe("0 0 600 480");
    const zoom = svg.querySelector(":scope > g.auth-network-zoom");
    const graph = zoom?.querySelector(":scope > g.auth-network-graph");
    assert(zoom && graph);
    expect([...zoom.children].map((group) => group.getAttribute("class"))).toEqual([
      "auth-network-dots",
      "auth-network-graph",
    ]);
    expect([...graph.children].map((group) => group.getAttribute("class"))).toEqual([
      "auth-network-edges",
      "auth-network-nodes",
    ]);
    const patterns = svg.querySelectorAll("pattern");
    expect(patterns).toHaveLength(1);
    const [pattern] = patterns;
    assert(pattern);
    expect(pattern.getAttribute("patternUnits")).toBe("userSpaceOnUse");
    const tileHeight = options.spacing * Math.sqrt(3);
    expect(Number(pattern.getAttribute("width"))).toBe(options.spacing);
    expect(Number(pattern.getAttribute("height"))).toBeCloseTo(tileHeight, 10);
    const marks = [...pattern.querySelectorAll("circle")];
    expect(marks.map(position)).toEqual(
      expect.arrayContaining([
        "0,0",
        `${options.spacing},0`,
        `0,${tileHeight}`,
        `${options.spacing},${tileHeight}`,
        `${options.spacing / 2},${tileHeight / 2}`,
      ]),
    );
    for (const mark of marks) {
      expect(Number(mark.getAttribute("r"))).toBeGreaterThanOrEqual(1.2);
      expect(Number(mark.getAttribute("r"))).toBeLessThanOrEqual(1.4);
    }
    const rect = zoom.querySelector("rect.auth-network-dots");
    assert(rect);
    const dimensions = ["x", "y", "width", "height"].map((attr) => Number(rect.getAttribute(attr)));
    expect(dimensions).toEqual([
      -3 * options.width,
      -3 * options.height,
      7 * options.width,
      7 * options.height,
    ]);
    expect(pattern.id).not.toBe("");
    expect(rect.getAttribute("fill")).toBe(`url(#${pattern.id})`);
    expect(mount().querySelector("pattern")?.id).not.toBe(pattern.id);
  });
});

describe("AuthNetwork growth", () => {
  it("draws every edge in order from the earlier node toward the new node", () => {
    const container = mount({ options, initialScene });
    const network = networkFor();
    const lines = [...container.querySelectorAll<SVGLineElement>("line.auth-network-edge")];
    const circles = [...container.querySelectorAll<SVGCircleElement>("circle.auth-network-node")];
    const byId = new Map(network.nodes.map((node) => [node.id, node]));
    expect(lines).toHaveLength(network.edges.length);
    expect(circles).toHaveLength(network.nodes.length);
    network.edges.forEach(({ from, to }, index) => {
      const line = lines[index];
      const start = byId.get(from);
      const end = byId.get(to);
      assert(line && start && end);
      expect(line.getAttribute("pathLength")).toBe("1");
      expect(["x1", "y1", "x2", "y2"].map((attr) => Number(line.getAttribute(attr)))).toEqual([
        start.x,
        start.y,
        end.x,
        end.y,
      ]);
    });
    network.nodes.forEach(({ x, y }, index) => {
      const circle = circles[index];
      assert(circle);
      expect(Number(circle.getAttribute("cx"))).toBe(x);
      expect(Number(circle.getAttribute("cy"))).toBe(y);
    });
  });

  it("marks only hubs and scales radius by degree", () => {
    const circles = [
      ...mount({ options, initialScene }).querySelectorAll("circle.auth-network-node"),
    ];
    const { nodes } = networkFor();
    expect(circles.filter((circle) => circle.getAttribute("data-hub") === "true")).toHaveLength(
      Math.max(4, Math.round(nodes.length / 40)),
    );
    const byDegree = nodes
      .map((node, index) => {
        const circle = circles[index];
        assert(circle);
        expect(circle.getAttribute("data-hub")).toBe(node.hub ? "true" : null);
        return { degree: node.degree, radius: Number(circle.getAttribute("r")) };
      })
      .sort((a, b) => a.degree - b.degree);
    byDegree.forEach(({ degree, radius }, i) => {
      expect(radius).toBeCloseTo(2.4 + degree * 0.35, 10);
      const previous = byDegree[i - 1];
      if (previous && previous.degree < degree) expect(radius).toBeGreaterThan(previous.radius);
      if (previous && previous.degree === degree) expect(radius).toBe(previous.radius);
    });
  });

  it("uses the accelerating schedule for nodes and their incoming edges", () => {
    const container = mount({ options, initialScene });
    const { nodes, edges } = networkFor();
    const circles = [...container.querySelectorAll<SVGCircleElement>(".auth-network-node")];
    const lines = [...container.querySelectorAll<SVGLineElement>(".auth-network-edge")];
    const delays = circles.map(time);
    expect(delays).toEqual(growthSchedule(nodes.length));
    let previousGap = Infinity;
    delays.slice(1).forEach((delay, i) => {
      const previous = delays[i];
      assert(previous !== undefined);
      const gap = delay - previous;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(previousGap);
      previousGap = gap;
    });
    const byId = new Map(nodes.map((node) => [node.id, node.order]));
    edges.forEach((edge, i) => {
      const line = lines[i];
      const destination = byId.get(edge.to);
      assert(line && destination !== undefined);
      expect(time(line)).toBe(delays[destination]);
    });
  });

  it("sets each zoom keyframe from the network's zoom stops", () => {
    const network = networkFor();
    const zoom = mount({ options, initialScene }).querySelector<SVGGElement>(".auth-network-zoom");
    assert(zoom);
    const stops = zoomStops(network, growthSchedule(network.nodes.length), options);
    expect(stops).toHaveLength(6);
    expect(zoom.style.getPropertyValue("--growth-duration")).toBe("8.5s");
    expect(zoom.style.getPropertyValue("--fade-delay")).toBe("10s");
    expect(NETWORK_MOTION.duration).toBe(8.5);
    stops.forEach(({ scale }, index) => {
      const value = zoom.style.getPropertyValue(`--z${index}`);
      expect(Number(value)).toBe(scale);
    });
  });
});

describe("AuthNetwork playback", () => {
  it("reproduces a scene and reflects the illustration around the centre of a symmetric lattice", () => {
    const first = nodePositions(mount({ options, initialScene }));
    const mirroredScene = { ...initialScene, mirror: true };
    const mirrored = nodePositions(mount({ options, initialScene: mirroredScene }));
    expect(first).toEqual(nodePositions(mount({ options, initialScene })));
    expect(mirrored).toEqual(networkFor(mirroredScene).nodes.map(({ x, y }) => `${x},${y}`));
    expect(mirrored).not.toEqual(first);
    expect([...mirrored].sort()).toEqual(
      networkFor()
        .nodes.map(({ x, y }) => `${options.width - x},${y}`)
        .sort(),
    );
  });

  it("replaces the animation subtree with the next illustration only after the graph fades out", async () => {
    const nextScene = vi.fn(() => nextIllustration);
    const container = mount({ options, initialScene, nextScene });
    const zoom = container.querySelector(".auth-network-zoom");
    const graph = container.querySelector(".auth-network-graph");
    const edge = container.querySelector(".auth-network-edge");
    const node = container.querySelector(".auth-network-node");
    assert(zoom && graph && edge && node);
    edge.dispatchEvent(animationEnd("auth-network-fade"));
    node.dispatchEvent(animationEnd("auth-network-fade"));
    graph.dispatchEvent(animationEnd("auth-network-draw"));
    expect(nextScene).not.toHaveBeenCalled();

    graph.dispatchEvent(animationEnd("auth-network-fade"));
    await vi.waitFor(() => expect(container.querySelector(".auth-network-zoom")).not.toBe(zoom));
    expect(nextScene).toHaveBeenCalledExactlyOnceWith(initialScene);
    expect(nodePositions(container)).toEqual(
      networkFor(nextIllustration).nodes.map(({ x, y }) => `${x},${y}`),
    );
    const newFirst = container.querySelector<SVGCircleElement>(".auth-network-node");
    assert(newFirst);
    expect(time(newFirst)).toBe(0);
  });

  it("does not schedule timers or animation frames", () => {
    const timers = [
      vi.spyOn(globalThis, "setTimeout"),
      vi.spyOn(globalThis, "setInterval"),
      vi.spyOn(globalThis, "requestAnimationFrame"),
    ];
    mount({ options, initialScene });
    timers.forEach((timer) => expect(timer).not.toHaveBeenCalled());
  });
});
