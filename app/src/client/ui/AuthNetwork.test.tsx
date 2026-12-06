// @vitest-environment happy-dom
import assert from "node:assert/strict";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  buildNetwork,
  growthSchedule,
  latticePoints,
  NETWORK_DEFAULTS,
  zoomStops,
} from "../lib/knowledgeGraph";
import { AuthNetwork } from "./AuthNetwork";

const options = { width: 600, height: 480, spacing: 40, count: 36, seed: 8, hubCount: 6 };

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
    expect(svg?.getAttribute("preserveAspectRatio")).toBe("xMidYMid slice");
    expect(container.querySelector("canvas")).toBeNull();
  });

  it("paints lattice dots first and network nodes above the edges", () => {
    const container = mount({ options });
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
    const dots = [...svg.querySelectorAll(".auth-network-dots > circle")];
    expect(
      dots.map((dot) => [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))]),
    ).toEqual(latticePoints(options).map(({ x, y }) => [x, y]));
    const dotPositions = new Set(dots.map(position));
    expect(nodePositions(container).every((node) => dotPositions.has(node))).toBe(true);
  });

  it("draws every edge in order from the earlier node toward the new node", () => {
    const container = mount({ options });
    const network = buildNetwork(options);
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
    const circles = [...mount({ options }).querySelectorAll("circle.auth-network-node")];
    const { nodes } = buildNetwork(options);
    expect(circles.filter((circle) => circle.getAttribute("data-hub") === "true")).toHaveLength(
      options.hubCount,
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
      expect(radius).toBeGreaterThanOrEqual(2.2);
      expect(radius).toBeLessThanOrEqual(5.5);
      const previous = byDegree[i - 1];
      if (previous && previous.degree < degree) expect(radius).toBeGreaterThan(previous.radius);
      if (previous && previous.degree === degree) expect(radius).toBe(previous.radius);
    });
  });

  it("uses the accelerating schedule for nodes and their incoming edges", () => {
    const container = mount({ options });
    const { nodes, edges } = buildNetwork(options);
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
    const network = buildNetwork(options);
    const zoom = mount({ options }).querySelector<SVGGElement>(".auth-network-zoom");
    assert(zoom);
    const stops = zoomStops(network, growthSchedule(network.nodes.length), options);
    expect(stops).toHaveLength(6);
    stops.forEach(({ scale }, index) => {
      const value = zoom.style.getPropertyValue(`--z${index}`);
      expect(Number(value)).toBe(scale);
    });
  });
});

describe("AuthNetwork playback", () => {
  it("renders the same coordinates for the same initial seed and varies for another seed", () => {
    const first = nodePositions(mount({ options, initialSeed: 38 }));
    expect(first).toEqual(nodePositions(mount({ options, initialSeed: 38 })));
    expect(first).toEqual(
      buildNetwork({ ...options, seed: 38 }).nodes.map(({ x, y }) => `${x},${y}`),
    );
    expect(first).not.toEqual(nodePositions(mount({ options, initialSeed: 72 })));
  });

  it("replaces the animation subtree with the next seed only when the graph fades out", async () => {
    const nextSeed = vi.fn(() => 72);
    const container = mount({ options, initialSeed: 38, nextSeed });
    const zoom = container.querySelector(".auth-network-zoom");
    const graph = container.querySelector(".auth-network-graph");
    const edge = container.querySelector(".auth-network-edge");
    const node = container.querySelector(".auth-network-node");
    assert(zoom && graph && edge && node);
    edge.dispatchEvent(animationEnd("auth-network-fade"));
    node.dispatchEvent(animationEnd("auth-network-fade"));
    graph.dispatchEvent(animationEnd("auth-network-draw"));
    expect(nextSeed).not.toHaveBeenCalled();

    graph.dispatchEvent(animationEnd("auth-network-fade"));
    await vi.waitFor(() => expect(container.querySelector(".auth-network-zoom")).not.toBe(zoom));
    expect(nextSeed).toHaveBeenCalledTimes(1);
    expect(nodePositions(container)).toEqual(
      buildNetwork({ ...options, seed: 72 }).nodes.map(({ x, y }) => `${x},${y}`),
    );
  });

  it("does not schedule timers or animation frames", () => {
    const timers = [
      vi.spyOn(globalThis, "setTimeout"),
      vi.spyOn(globalThis, "setInterval"),
      vi.spyOn(globalThis, "requestAnimationFrame"),
    ];
    mount({ options });
    timers.forEach((timer) => expect(timer).not.toHaveBeenCalled());
  });
});
