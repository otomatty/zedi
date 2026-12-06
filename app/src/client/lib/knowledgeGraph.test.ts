import assert from "node:assert/strict";
import { describe, expect, it } from "vitest";
import {
  buildNetwork,
  growthSchedule,
  latticeNeighbors,
  latticePoints,
  mulberry32,
  NETWORK_DEFAULTS,
  NETWORK_MOTION,
  type LatticePoint,
  selectParent,
  shapeFor,
  zoomStops,
} from "./knowledgeGraph";

import { ILLUSTRATIONS, illustrationSites } from "./networkIllustrations";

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

const settings = { ...NETWORK_DEFAULTS, seed: 37 };
const illustration = (id: string) => {
  const figure = ILLUSTRATIONS.find((figure) => figure.id === id);
  assert(figure);
  return figure;
};
const keyOf = (point: LatticePoint) => point.site.join();

function partition<T>(vertices: readonly T[], adjacent: (a: T, b: T) => boolean) {
  const visited = new Set<T>();
  return vertices.flatMap((root) => {
    if (visited.has(root)) return [];
    const group = [root];
    visited.add(root);
    for (const vertex of group) {
      for (const other of vertices) {
        if (!visited.has(other) && adjacent(vertex, other)) {
          visited.add(other);
          group.push(other);
        }
      }
    }
    return [group];
  });
}

const closeEnough = (a: LatticePoint, b: LatticePoint, spacing: number) =>
  Math.abs(Math.hypot(a.x - b.x, a.y - b.y) - spacing) < 1e-8;

describe("buildNetwork", () => {
  const denseSites = () =>
    latticePoints(area).filter(({ x, y }) => x >= 160 && x <= 440 && y >= 100 && y <= 380);

  it("is deterministic for a seed and varies with the seed", () => {
    const sites = denseSites();
    expect(buildNetwork(sites, settings)).toEqual(buildNetwork(sites, settings));
    expect(buildNetwork(sites, settings).edges).not.toEqual(
      buildNetwork(sites, { ...settings, seed: 74 }).edges,
    );
  });

  it.each([
    ["mountains", 0],
    ["boat", 37],
    ["whale", 91],
    ["cat", 7],
  ] as const)(
    "fills every site of %s for seed %i and preserves its connected components",
    (id, seed) => {
      const sites = illustrationSites(illustration(id));
      const { nodes, edges } = buildNetwork(sites, { seed });
      expect(nodes).toHaveLength(sites.length);
      expect(nodes.map(({ order }) => order)).toEqual(sites.map((_, order) => order));
      expect(new Set(nodes.map(({ id }) => id)).size).toBe(sites.length);
      expect(nodes.map(keyOf).sort()).toEqual(sites.map(keyOf).sort());
      const points = new Map(sites.map((point) => [keyOf(point), point]));
      for (const node of nodes) {
        const point = points.get(keyOf(node));
        assert(point);
        expect(node).toMatchObject(point);
      }
      const distance = ({ x, y }: LatticePoint) => Math.hypot(x - 430, y - 400);
      const root = nodes[0];
      assert(root);
      expect(distance(root)).toBeCloseTo(Math.min(...sites.map(distance)), 10);

      const byId = new Map(nodes.map((node) => [node.id, node]));
      const pairs = new Set<string>();
      expect(new Set(edges.map((edge) => edge.id)).size).toBe(edges.length);
      for (const { from, to, order } of edges) {
        const start = byId.get(from);
        const end = byId.get(to);
        assert(start && end);
        expect(start.order).toBeLessThan(end.order);
        expect(order).toBe(end.order);
        expect(closeEnough(start, end, 24)).toBe(true);
        pairs.add([from, to].sort().join());
      }
      expect(pairs.size).toBe(edges.length);

      const adjacentComponents = partition(nodes, (a, b) => closeEnough(a, b, 24));
      const connectedComponents = partition(nodes, (a, b) => pairs.has([a.id, b.id].sort().join()));
      const componentKeys = (parts: LatticePoint[][]) =>
        parts.map((part) => part.map(keyOf).sort().join("|")).sort();
      expect(componentKeys(connectedComponents)).toEqual(componentKeys(adjacentComponents));
      for (const component of adjacentComponents) {
        const [first, ...rest] = component.sort((a, b) => a.order - b.order);
        assert(first);
        expect(edges.some(({ to }) => to === first.id)).toBe(false);
        const ids = new Set(component.map(({ id }) => id));
        for (const node of rest) {
          const incoming = edges.filter(({ to }) => to === node.id);
          expect(incoming.length).toBeGreaterThanOrEqual(1);
          expect(incoming.length).toBeLessThanOrEqual(3);
          expect(incoming.every(({ from }) => ids.has(from))).toBe(true);
        }
      }
    },
  );

  it("starts the sun at the nearest site when the mountain is still growing", () => {
    const sites = illustrationSites(illustration("mountains"));
    const { nodes } = buildNetwork(sites, settings);
    const first = nodes[0];
    assert(first);
    const scale = 740 / 120;
    const inSun = ({ x, y }: LatticePoint) =>
      Math.hypot((x - 430) / scale + 60 - 98, (y - 427) / scale + 50 - 20) <= 10;
    const sun = nodes.filter(inSun);
    const firstSun = sun[0];
    assert(firstSun);
    const distance = ({ x, y }: LatticePoint) => Math.hypot(x - first.x, y - first.y);
    expect(distance(firstSun)).toBeCloseTo(Math.min(...sun.map(distance)), 10);
    expect(firstSun.order).toBe(Math.ceil((sites.length * 0.7) / 2));
    expect(nodes.slice(firstSun.order + 1).some((node) => !inSun(node))).toBe(true);
  });

  it("starts nearer components first and starts immediately if the frontier is exhausted", () => {
    const sites = latticePoints({ width: 220, height: 15, spacing: 20 }).filter(
      ({ x, y }) => y === 0 && [0, 20, 40, 60, 100, 160, 180, 200, 220].includes(x),
    );
    const { nodes, edges } = buildNetwork(sites, { width: 200, height: 15 }, () => 0);
    expect(nodes.map(({ x }) => x)).toEqual([100, 60, 40, 20, 0, 160, 180, 200, 220]);
    expect(edges).toHaveLength(6);
  });

  it("counts degree from the edges, ranks hubs, and gives ties to earlier nodes", () => {
    const { nodes, edges } = buildNetwork(illustrationSites(illustration("mountains")), settings);
    for (const node of nodes) {
      expect(node.degree).toBe(
        edges.filter(({ from, to }) => from === node.id || to === node.id).length,
      );
    }
    const rank = [...nodes].sort((a, b) => b.degree - a.degree || a.order - b.order);
    expect(rank.map(({ hub }) => hub)).toEqual(
      rank.map((_, i) => i < Math.round(nodes.length / 40)),
    );
    const tiedSites = latticePoints({ width: 80, height: 0, spacing: 20 });
    const tied = buildNetwork(tiedSites, { width: 80, height: 0 }, () => 0);
    expect(tied.nodes.map(({ hub }) => hub)).toEqual([true, true, true, true, false]);
  });

  it("fills a narrow row and handles empty input", () => {
    const sites = latticePoints({ width: 160, height: 0, spacing: 40 });
    const { nodes, edges } = buildNetwork(sites, { width: 160, height: 15 }, () => 0);
    expect(nodes.map(({ x }) => x).sort((a, b) => a - b)).toEqual([0, 40, 80, 120, 160]);
    expect(edges).toHaveLength(4);
    expect(buildNetwork([])).toEqual({ nodes: [], edges: [] });
  });

  it("adds no optional links at zero and adds all available links up to the cap at one", () => {
    const sites = denseSites();
    const shape = { hubBias: 0, tipBias: 0, extraLinkChance: 0 };
    const tree = buildNetwork(sites, { ...settings, shape }, () => 0);
    expect(tree.edges).toHaveLength(tree.nodes.length - 1);

    const { nodes, edges } = buildNetwork(sites, {
      ...settings,
      shape: { ...shape, extraLinkChance: 1 },
    });
    const counts = nodes.slice(1).map((node) => {
      const available = nodes
        .slice(0, node.order)
        .filter((earlier) => closeEnough(earlier, node, area.spacing)).length;
      const incoming = edges.filter((edge) => edge.to === node.id).length;
      expect(incoming).toBe(Math.min(available, 3));
      return incoming;
    });
    expect(counts).toContain(3);
  });
});

describe("selectParent", () => {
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
    expect(selectParent([2, 0, 0, 0], () => draw, 1)).toBe(expected);
  });
});

describe("network shape", () => {
  it.each([
    ["hubBias", 0, 2],
    ["tipBias", 0, 0.85],
    ["extraLinkChance", 0.15, 0.5],
  ] as const)("varies %s across its range reproducibly", (parameter, min, max) => {
    const samples = Array.from({ length: 200 }, (_, seed) => {
      const shape = shapeFor(seed);
      expect(shapeFor(seed)).toEqual(shape);
      expect(shape[parameter]).toBeGreaterThanOrEqual(min);
      expect(shape[parameter]).toBeLessThanOrEqual(max);
      return shape[parameter];
    });
    expect(Math.min(...samples)).toBeLessThan(min + (max - min) / 3);
    expect(Math.max(...samples)).toBeGreaterThan(min + (2 * (max - min)) / 3);
  });

  it("increases link density, extends tips, and concentrates degree in hubs across seeds", () => {
    const base = { hubBias: 0, tipBias: 0, extraLinkChance: 0 };
    const sites = illustrationSites(illustration("tree"));
    const means = Array.from({ length: 24 }, (_, seed) => {
      const tree = buildNetwork(sites, { seed, shape: base });
      const mesh = buildNetwork(sites, { seed, shape: { ...base, extraLinkChance: 0.5 } });
      const tips = buildNetwork(sites, { seed, shape: { ...base, tipBias: 0.85 } });
      const hubs = buildNetwork(sites, { seed, shape: { ...base, hubBias: 2 } });
      const lowDegreeShare = (network: typeof tree) =>
        network.nodes.filter(({ degree }) => degree <= 2).length / network.nodes.length;
      const maxDegree = (network: typeof tree) =>
        Math.max(...network.nodes.map(({ degree }) => degree));
      expect(tree.edges).toHaveLength(tree.nodes.length - 1);
      expect(mesh.edges.length).toBeGreaterThan(tree.edges.length);
      return {
        tips: lowDegreeShare(tips) - lowDegreeShare(tree),
        hubs: maxDegree(hubs) - maxDegree(tree),
      };
    });
    expect(means.reduce((sum, sample) => sum + sample.tips, 0) / means.length).toBeGreaterThan(
      0.02,
    );
    expect(means.reduce((sum, sample) => sum + sample.hubs, 0) / means.length).toBeGreaterThan(0);
  });
});

function interval(times: number[], index: number) {
  const previous = times[index - 1];
  const current = times[index];
  assert(previous !== undefined && current !== undefined);
  return current - previous;
}

describe("growthSchedule", () => {
  it("accelerates from the first node and completes within the growth duration", () => {
    const times = growthSchedule(150, { duration: 16, acceleration: 3 });
    expect(times).toHaveLength(150);
    expect(times[0]).toBe(0);
    expect(times.at(-1)).toBeLessThanOrEqual(16);
    expect(times.at(-1)).toBeGreaterThan(15.9);
    let previousGap = Infinity;
    for (const [index, time] of times.slice(1).entries()) {
      const previous = times[index];
      assert(previous !== undefined);
      const gap = time - previous;
      expect(gap).toBeGreaterThan(0);
      expect(gap).toBeLessThan(previousGap);
      previousGap = gap;
    }
    expect(times[1]).toBeGreaterThan(0.6);
    expect(times[1]).toBeLessThan(0.9);
    expect(previousGap).toBeCloseTo(1 / 30, 2);
  });

  it.each([200, 350])("starts slowly and reaches the final burst with %i sites", (count) => {
    const times = growthSchedule(count);
    expect(times[1]).toBeGreaterThanOrEqual(0.4);
    expect(times[1]).toBeLessThanOrEqual(0.8);
    expect(times.at(-1)).toBeGreaterThan(8.4);
    expect(times.at(-1)).toBeLessThanOrEqual(8.5);
    expect(interval(times, count - 1)).toBeLessThan(0.01);
  });

  it("lengthens early intervals and shortens late ones with higher acceleration", () => {
    const slow = growthSchedule(150, { duration: 12, acceleration: 1 });
    const fast = growthSchedule(150, { duration: 12, acceleration: 4 });
    expect(interval(fast, 1)).toBeGreaterThan(interval(slow, 1));
    expect(interval(fast, 149)).toBeLessThan(interval(slow, 149));
    expect(fast[149]).toBeLessThanOrEqual(12);
  });

  it("handles one node, an empty network, and constant speed", () => {
    expect(growthSchedule(1)).toEqual([0]);
    expect(growthSchedule(0)).toEqual([]);
    expect(growthSchedule(5, { duration: 10, acceleration: 0 })).toEqual([0, 2, 4, 6, 8]);
  });
});

describe("zoomStops", () => {
  it.each([
    ["mountains", 0, false],
    ["boat", 37, true],
    ["deer", 91, false],
    ["whale", 82, true],
  ] as const)(
    "keeps %s inside the safety frame throughout seed %i (mirror %s)",
    (id, seed, mirror) => {
      const network = buildNetwork(illustrationSites(illustration(id), { mirror }), { seed });
      const { width, height, frame } = NETWORK_DEFAULTS;
      const { duration, stops: count } = NETWORK_MOTION;
      const maxZoom = 2.75;
      const times = growthSchedule(network.nodes.length);
      const stops = zoomStops(network, times, { maxZoom });
      expect(stops).toHaveLength(count);
      expect(stops[0]?.at).toBe(0);
      expect(stops[0]?.scale).toBeGreaterThan(1);
      expect(stops.at(-1)).toEqual({ at: 1, scale: 1 });
      for (const [index, end] of stops.slice(1).entries()) {
        const start = stops[index];
        assert(start);
        expect(end.at).toBeGreaterThan(start.at);
        expect(end.scale).toBeLessThanOrEqual(start.scale);
        expect(start.scale).toBeLessThanOrEqual(maxZoom);
        expect(end.scale).toBeGreaterThanOrEqual(1);

        for (const node of network.nodes) {
          const time = times[node.order];
          assert(time !== undefined);
          const birth = time / duration;
          const samples = Array.from({ length: 11 }, (_, step) => step / 10);
          samples.push((birth - start.at) / (end.at - start.at));
          for (const fraction of samples) {
            if (
              fraction < 0 ||
              fraction > 1 ||
              birth > start.at + fraction * (end.at - start.at) + 1e-12
            )
              continue;
            const scale = start.scale + fraction * (end.scale - start.scale);
            const x = width / 2 + scale * (node.x - width / 2);
            const y = height / 2 + scale * (node.y - height / 2);
            expect(x).toBeGreaterThanOrEqual(frame.x - 1e-9);
            expect(y).toBeGreaterThanOrEqual(frame.y - 1e-9);
            expect(x).toBeLessThanOrEqual(frame.x + frame.width + 1e-9);
            expect(y).toBeLessThanOrEqual(frame.y + frame.height + 1e-9);
          }
        }
      }
    },
  );

  it("honours each side of an off-centre frame and still ends at natural scale", () => {
    const frame = { x: 100, y: 200, width: 500, height: 500 };
    const options = { width: 800, height: 800, frame, maxZoom: 3, stops: 3, duration: 8 };
    const nodes = [
      { x: 530, y: 520, site: [0, 0] as const, id: 0, order: 0, degree: 0, hub: true },
    ];
    expect(zoomStops({ nodes }, [0], options)).toEqual([
      { at: 0, scale: 200 / 130 },
      { at: 0.5, scale: 200 / 130 },
      { at: 1, scale: 1 },
    ]);
    const [node] = nodes;
    assert(node);
    expect(zoomStops({ nodes: [{ ...node, x: 400, y: 400 }] }, [0], options)[0]).toEqual({
      at: 0,
      scale: 3,
    });
  });
});
