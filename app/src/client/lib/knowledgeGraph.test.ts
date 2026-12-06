import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  buildNetwork,
  latticeNeighbors,
  latticePoints,
  mulberry32,
  NETWORK_DEFAULTS,
  selectParent,
} from "./knowledgeGraph";

const area = { width: 600, height: 480, spacing: 40 };
const pointAt = ([i, j]: readonly [number, number], spacing: number) => ({
  x: (i + Math.abs(j % 2) / 2) * spacing,
  y: (j * spacing * Math.sqrt(3)) / 2,
});

describe("triangular lattice", () => {
  it.each([2, 3])("has six reciprocal neighbours at 60-degree intervals in row %i", (row) => {
    const site = [4, row] as const;
    const { x, y } = pointAt(site, area.spacing);
    const neighbors = latticeNeighbors(site);
    expect(neighbors).toHaveLength(6);
    const angles = neighbors
      .map((neighbor) => {
        const p = pointAt(neighbor, area.spacing);
        expect(Math.abs(Math.hypot(p.x - x, p.y - y) - area.spacing)).toBeLessThan(1e-9);
        expect(latticeNeighbors(neighbor)).toContainEqual(site);
        return Math.atan2(p.y - y, p.x - x);
      })
      .sort((a, b) => a - b);

    const first = angles[0];
    assert(first !== undefined);
    angles.forEach((angle, index) => expect(angle - first).toBeCloseTo((index * Math.PI) / 3, 10));
  });

  it("covers the entire view with unique sites at their lattice coordinates", () => {
    const points = latticePoints(area);
    const rows = [...new Set(points.map((point) => point.site[1]))];
    expect(rows).toContain(0);
    expect(Math.max(...points.map((p) => p.y))).toBeGreaterThanOrEqual(area.height);
    expect(new Set(points.map((p) => p.site.join())).size).toBe(points.length);
    for (const point of points) {
      const expected = pointAt(point.site, area.spacing);
      expect(point.x).toBeCloseTo(expected.x, 10);
      expect(point.y).toBeCloseTo(expected.y, 10);
      expect(point.x).toBeGreaterThanOrEqual(-area.spacing);
      expect(point.x).toBeLessThanOrEqual(area.width + area.spacing);
      expect(point.y).toBeGreaterThanOrEqual(-area.spacing);
      expect(point.y).toBeLessThanOrEqual(area.height + area.spacing);
    }
    for (const x of [0, area.width]) {
      for (const y of [0, area.height]) {
        expect(Math.min(...points.map((p) => Math.hypot(p.x - x, p.y - y)))).toBeLessThanOrEqual(
          area.spacing,
        );
      }
    }
    for (const row of rows) {
      const xs = points
        .filter(({ site }) => site[1] === row)
        .map(({ x }) => x)
        .sort((a, b) => a - b);
      expect(xs[0]).toBeLessThanOrEqual(0);
      expect(xs.at(-1)).toBeGreaterThanOrEqual(area.width);
      xs.slice(1).forEach((x, index) => {
        const previous = xs[index];
        assert(previous !== undefined);
        expect(x - previous).toBe(area.spacing);
      });
    }
  });

  it.each([0, -1, Infinity, NaN])("does not enumerate a grid at spacing %s", (spacing) => {
    expect(latticePoints({ ...area, spacing })).toEqual([]);
  });

  it("uses mulberry32's unsigned 32-bit seed and output", () => {
    const rng = mulberry32(1);
    const equivalent = mulberry32(2 ** 32 + 1);
    const samples = Array.from({ length: 3 }, () => rng());
    expect(samples).toEqual([0.6270739405881613, 0.002735721180215478, 0.5274470399599522]);
    expect(Array.from({ length: 3 }, () => equivalent())).toEqual(samples);
  });
});

describe("buildNetwork", () => {
  const options = { ...area, seed: 37, count: 36, hubCount: 5, margin: 40 };

  it("is deterministic for a seed and varies with the seed", () => {
    expect(buildNetwork(options)).toEqual(buildNetwork(options));
    expect(buildNetwork(options).edges).not.toEqual(buildNetwork({ ...options, seed: 74 }).edges);
  });

  it("creates the default number of nodes and hubs", () => {
    const { nodes } = buildNetwork();
    expect(nodes).toHaveLength(44);
    expect(nodes.filter((node) => node.hub)).toHaveLength(4);
    expect(NETWORK_DEFAULTS.extraLinkChance).toBe(0.22);
    expect(buildNetwork(NETWORK_DEFAULTS)).toEqual(buildNetwork());
  });

  it("starts nearest the centre and places the requested number of distinct nodes", () => {
    const { nodes } = buildNetwork(options);
    expect(nodes).toHaveLength(options.count);
    expect(new Set(nodes.map((node) => node.id)).size).toBe(nodes.length);
    expect(new Set(nodes.map((node) => node.site.join())).size).toBe(nodes.length);
    for (const [order, node] of nodes.entries()) {
      expect(node.order).toBe(order);
      const expected = pointAt(node.site, area.spacing);
      expect(node.x).toBeCloseTo(expected.x, 10);
      expect(node.y).toBeCloseTo(expected.y, 10);
    }
    const distance = ({ x, y }: { x: number; y: number }) => Math.hypot(x - 300, y - 240);
    const root = nodes[0];
    assert(root);
    expect(distance(root)).toBeCloseTo(Math.min(...latticePoints(area).map(distance)), 10);
  });

  it("links each new node back to one to three earlier neighbours with unique edges", () => {
    const { nodes, edges } = buildNetwork(options);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const pairs = new Set<string>();
    const root = nodes[0];
    assert(root);
    const reached = new Set([root.id]);
    expect(new Set(edges.map((edge) => edge.id)).size).toBe(edges.length);
    for (const edge of edges) {
      const from = byId.get(edge.from);
      const to = byId.get(edge.to);
      assert(from && to);
      expect(from.order).toBeLessThan(to.order);
      expect(edge.order).toBe(to.order);
      expect(Math.hypot(from.x - to.x, from.y - to.y)).toBeCloseTo(area.spacing, 10);
      pairs.add([from.id, to.id].sort().join());
    }
    expect(pairs.size).toBe(edges.length);
    for (const node of nodes.slice(1)) {
      const incoming = edges.filter((edge) => edge.to === node.id);
      expect(incoming.length).toBeGreaterThanOrEqual(1);
      expect(incoming.length).toBeLessThanOrEqual(3);
      expect(incoming.every((edge) => reached.has(edge.from))).toBe(true);
      reached.add(node.id);
    }
  });

  it("counts degrees from the edges and gives ties to older hubs", () => {
    const { nodes, edges } = buildNetwork(options);
    for (const node of nodes) {
      expect(node.degree).toBe(
        edges.filter(({ from, to }) => from === node.id || to === node.id).length,
      );
    }
    const hubs = nodes.filter((node) => node.hub);
    const others = nodes.filter((node) => !node.hub);
    expect(hubs).toHaveLength(options.hubCount);
    for (const hub of hubs) {
      for (const other of others) {
        expect(hub.degree).toBeGreaterThanOrEqual(other.degree);
        if (hub.degree === other.degree) expect(hub.order).toBeLessThan(other.order);
      }
    }
    const tied = buildNetwork({ ...options, count: 2, hubCount: 1 });
    expect(tied.nodes.map((node) => node.hub)).toEqual([true, false]);
  });

  it.each([
    { x: 35, y: 20, width: 250, height: 275 },
    { x: 240, y: 180, width: 120, height: 120 },
  ])("preserves the margins and the whole keep-out rectangle at $x,$y", (keepOut) => {
    const isInside = ({ x, y }: { x: number; y: number }) =>
      x >= options.margin &&
      x <= area.width - options.margin &&
      y >= options.margin &&
      y <= area.height - options.margin &&
      !(
        x >= keepOut.x &&
        x <= keepOut.x + keepOut.width &&
        y >= keepOut.y &&
        y <= keepOut.y + keepOut.height
      );
    const { nodes } = buildNetwork({ ...options, keepOut });
    expect(nodes).toHaveLength(options.count);
    expect(nodes.every(isInside)).toBe(true);
    const distance = ({ x, y }: { x: number; y: number }) => Math.hypot(x - 300, y - 240);
    const root = nodes[0];
    assert(root);
    expect(distance(root)).toBeCloseTo(
      Math.min(...latticePoints(area).filter(isInside).map(distance)),
      10,
    );
  });

  it("stops after filling a narrow row, including sites on the margins", () => {
    const { nodes, edges } = buildNetwork(
      {
        width: 160,
        height: 28,
        spacing: 40,
        margin: 0,
        count: 44,
        keepOut: { x: -30, y: -30, width: 1, height: 1 },
      },
      () => 0,
    );
    expect(nodes.map(({ x }) => x).sort((a, b) => a - b)).toEqual([0, 40, 80, 120, 160]);
    expect(edges).toHaveLength(4);
  });

  it("produces an empty graph with no requested or allowed nodes", () => {
    const empty = { nodes: [], edges: [] };
    expect(buildNetwork({ ...options, count: 0 })).toEqual(empty);
    expect(buildNetwork({ ...options, margin: 400 })).toEqual(empty);
  });

  it("adds no optional links at zero and adds all available links up to the cap at one", () => {
    const tree = buildNetwork({ ...options, extraLinkChance: 0 }, () => 0);
    expect(tree.edges).toHaveLength(tree.nodes.length - 1);

    const { nodes, edges } = buildNetwork({ ...options, extraLinkChance: 1 });
    const counts = nodes.slice(1).map((node) => {
      const available = nodes
        .slice(0, node.order)
        .filter(
          (earlier) =>
            Math.abs(Math.hypot(earlier.x - node.x, earlier.y - node.y) - area.spacing) < 1e-9,
        ).length;
      const incoming = edges.filter((edge) => edge.to === node.id).length;
      expect(incoming).toBe(Math.min(available, 3));
      return incoming;
    });
    expect(counts).toContain(3);
  });

  it.each([
    [0, 0],
    [0.499, 0],
    [0.5, 1],
    [0.666, 1],
    [0.667, 2],
    [0.833, 2],
    [0.834, 3],
    [0.999, 3],
  ])("maps draw %s to weighted candidate %i", (draw, expected) => {
    expect(selectParent([3, 1, 1, 1], () => draw)).toBe(expected);
  });
});
