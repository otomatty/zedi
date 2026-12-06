// @vitest-environment happy-dom
import assert from "node:assert/strict";
import { render } from "hono/jsx/dom";
import { afterEach, describe, expect, it, vi } from "vitest";
import { buildNetwork, latticePoints, NETWORK_DEFAULTS } from "../lib/knowledgeGraph";
import { AuthNetwork } from "./AuthNetwork";

const options = { width: 600, height: 480, spacing: 40, count: 36, seed: 8, hubCount: 6 };

function mount(props?: { options: typeof options }) {
  const container = document.createElement("div");
  render(<AuthNetwork {...props} />, container);
  return container;
}

function time(element: SVGElement): number {
  const delay = element.style.getPropertyValue("--d");
  expect(delay).toMatch(/^\d+(\.\d+)?s$/);
  return Number.parseFloat(delay);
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
    expect(
      [...svg.children].map((group) => [group.localName, group.getAttribute("class")]),
    ).toEqual([
      ["g", "auth-network-dots"],
      ["g", "auth-network-edges"],
      ["g", "auth-network-nodes"],
    ]);
    const dots = [...svg.querySelectorAll(".auth-network-dots > circle")];
    expect(
      dots.map((dot) => [Number(dot.getAttribute("cx")), Number(dot.getAttribute("cy"))]),
    ).toEqual(latticePoints(options).map(({ x, y }) => [x, y]));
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
      expect(radius).toBeGreaterThan(0);
      expect(radius).toBeLessThanOrEqual(10);
      const previous = byDegree[i - 1];
      if (previous && previous.degree < degree) expect(radius).toBeGreaterThan(previous.radius);
      if (previous && previous.degree === degree) expect(radius).toBe(previous.radius);
    });
  });

  it("sets increasing node delays and starts each edge within its destination node's step", () => {
    const container = mount({ options });
    const { nodes, edges } = buildNetwork(options);
    const circles = [...container.querySelectorAll<SVGCircleElement>(".auth-network-node")];
    const lines = [...container.querySelectorAll<SVGLineElement>(".auth-network-edge")];
    const delays = circles.map(time);
    expect(delays[0]).toBe(0);
    delays.slice(1).forEach((delay, i) => {
      const previous = delays[i];
      assert(previous !== undefined);
      expect(delay - previous).toBeCloseTo(0.28, 8);
    });
    const byId = new Map(nodes.map((node) => [node.id, node.order]));
    edges.forEach((edge, i) => {
      const line = lines[i];
      const destination = byId.get(edge.to);
      assert(line && destination !== undefined);
      const nodeDelay = delays[destination];
      assert(nodeDelay !== undefined);
      const start = time(line);
      expect(start).toBeGreaterThanOrEqual(nodeDelay);
      expect(start).toBeLessThan(nodeDelay + 0.28);
    });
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
