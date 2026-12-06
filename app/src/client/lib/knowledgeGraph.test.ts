import { describe, expect, it } from "vitest";
import {
  DEFAULT_LATTICE,
  GRAPH_DEFAULTS,
  SHELL_RADII,
  SHELL_SIZES,
  createGraph,
  degrees,
  growGraph,
  latticeSites,
  mulberry32,
  shellOf,
  siteNeighbors,
  type KnowledgeGraph,
  type Lattice,
  type Vec3,
} from "./knowledgeGraph";

/** Fails the test when a lookup found nothing. / 見つからなければテストを失敗させる。 */
function must<T>(value: T | null | undefined): T {
  if (value === null || value === undefined) throw new Error("expected a value");
  return value;
}

const gap = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const pairKey = (a: number, b: number) => (a < b ? `${a}-${b}` : `${b}-${a}`);
const sites = DEFAULT_LATTICE.sites;
const shellSites = (shell: number) => sites.map((_, i) => i).filter((i) => shellOf(i) === shell);

function isConnected(count: number, links: readonly (readonly [number, number])[]): boolean {
  const seen = new Set<number>([0]);
  const stack = [0];
  while (stack.length > 0) {
    const at = must(stack.pop());
    for (const [a, b] of links) {
      const other = a === at ? b : b === at ? a : null;
      if (other !== null && !seen.has(other)) {
        seen.add(other);
        stack.push(other);
      }
    }
  }
  return seen.size === count;
}

const graphConnected = (g: KnowledgeGraph) =>
  isConnected(
    g.nodes.length,
    g.edges.map((e) => [
      g.nodes.findIndex((n) => n.id === e.from),
      g.nodes.findIndex((n) => n.id === e.to),
    ]),
  );

function grow(seed: number, times: number, count = 5) {
  const rng = mulberry32(seed);
  let graph = createGraph(rng, count);
  for (let i = 1; i <= times; i++) graph = growGraph(graph, rng, i * 1000).graph;
  return graph;
}

/** The shared invariants of any graph on the default lattice. */
function expectValid(graph: KnowledgeGraph) {
  const siteIds = graph.nodes.map((n) => n.site);
  expect(new Set(siteIds).size).toBe(siteIds.length);
  expect(new Set(graph.nodes.map((n) => n.id)).size).toBe(graph.nodes.length);
  for (const n of graph.nodes) expect(n.position).toEqual(sites[n.site]);
  const keys = graph.edges.map((e) => pairKey(e.from, e.to));
  expect(new Set(keys).size).toBe(keys.length);
  for (const e of graph.edges) {
    expect(e.from).not.toBe(e.to);
    const a = must(graph.nodes.find((n) => n.id === e.from));
    const b = must(graph.nodes.find((n) => n.id === e.to));
    expect(DEFAULT_LATTICE.neighbors[a.site]).toContain(b.site);
  }
}

/** A rng that returns the given first value, then continues from a seeded stream. */
function firstThen(first: number, seed = 7) {
  const rest = mulberry32(seed);
  let used = false;
  return () => {
    if (used) return rest();
    used = true;
    return first;
  };
}

describe("mulberry32", () => {
  it("matches the published mulberry32 sequence for seed 1", () => {
    expect(mulberry32(1)()).toBeCloseTo(0.6270739405881613, 12);
  });

  it("is deterministic per seed and stays within [0, 1)", () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const xs = Array.from({ length: 50 }, () => a());
    expect(xs).toEqual(Array.from({ length: 50 }, () => b()));
    expect(xs.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(xs).size).toBeGreaterThan(40);
    expect(mulberry32(43)()).not.toBe(xs[0]);
  });
});

describe("latticeSites", () => {
  it("has 63 sites in shells of 1, 12, 20 and 30", () => {
    expect(sites).toHaveLength(63);
    expect(SHELL_SIZES).toEqual([1, 12, 20, 30]);
    SHELL_SIZES.forEach((size, shell) => expect(shellSites(shell)).toHaveLength(size));
  });

  it("puts the centre at the origin and every other site at its shell's radius", () => {
    expect(sites[0]).toEqual([0, 0, 0]);
    for (let shell = 1; shell < 4; shell++) {
      for (const i of shellSites(shell)) {
        expect(Math.hypot(...must(sites[i]))).toBeCloseTo(must(SHELL_RADII[shell]), 9);
      }
    }
  });

  it("has no repeated site and is symmetric about the origin", () => {
    for (const p of sites) {
      expect(sites.filter((q) => gap(p, q) < 1e-9)).toHaveLength(1);
      expect(sites.some((q) => gap(q, [-p[0], -p[1], -p[2]]) < 1e-9)).toBe(true);
    }
  });

  it.each([
    [1, 5],
    [2, 3],
    [3, 4],
  ])("gives each shell %i corner exactly %i equally near corners in its own shell", (shell, n) => {
    for (const i of shellSites(shell)) {
      const gaps = shellSites(shell)
        .filter((j) => j !== i)
        .map((j) => gap(must(sites[i]), must(sites[j])));
      const best = Math.min(...gaps);
      expect(gaps.filter((g) => g < best + 1e-9)).toHaveLength(n);
    }
  });

  it("scales with the radii given and is deterministic", () => {
    const big = latticeSites([0, 2, 3, 4]);
    expect(big).toHaveLength(63);
    expect(Math.hypot(...must(big[1]))).toBeCloseTo(2, 9);
    expect(Math.hypot(...must(big[13]))).toBeCloseTo(3, 9);
    expect(Math.hypot(...must(big[33]))).toBeCloseTo(4, 9);
    expect(latticeSites()).toEqual(latticeSites());
  });
});

describe("shellOf", () => {
  it("maps site numbers to shells at the boundaries", () => {
    expect([0, 1, 12, 13, 32, 33, 62].map(shellOf)).toEqual([0, 1, 1, 2, 2, 3, 3]);
  });
});

describe("siteNeighbors", () => {
  const { neighbors } = DEFAULT_LATTICE;

  it("is symmetric, never self-referencing, and gives every site a neighbour", () => {
    expect(neighbors).toHaveLength(63);
    neighbors.forEach((list, i) => {
      expect(list.length).toBeGreaterThan(0);
      expect(list).not.toContain(i);
      expect(new Set(list).size).toBe(list.length);
      for (const j of list) expect(neighbors[j]).toContain(i);
    });
  });

  it("is connected across all sites", () => {
    const links = neighbors.flatMap((list, i) => list.map((j) => [i, j] as const));
    expect(isConnected(63, links)).toBe(true);
  });

  it("joins the centre to the icosahedron and keeps the icosahedron's five-way rim", () => {
    expect(neighbors[0]).toEqual(shellSites(1));
    for (const i of shellSites(1)) {
      const same = must(neighbors[i]).filter((j) => shellOf(j) === 1);
      expect(same).toHaveLength(5);
      expect(must(neighbors[i])).toContain(0);
    }
  });

  it("joins only the same or adjacent shells", () => {
    neighbors.forEach((list, i) => {
      for (const j of list) expect(Math.abs(shellOf(i) - shellOf(j))).toBeLessThanOrEqual(1);
    });
  });

  it("is recomputed from the sites it is given", () => {
    const line = latticeSites([0, 3, 5, 8]);
    expect(siteNeighbors(line)).toEqual(siteNeighbors(latticeSites([0, 1, 2, 4])));
  });
});

describe("createGraph", () => {
  it("makes the requested number of connected nodes, centre first, on different sites", () => {
    for (const count of [1, 2, 5, 20]) {
      const graph = createGraph(mulberry32(1), count);
      expect(graph.nodes).toHaveLength(count);
      expect(graph.edges).toHaveLength(count - 1);
      expect(must(graph.nodes[0]).site).toBe(0);
      expect(graphConnected(graph)).toBe(true);
      expectValid(graph);
    }
  });

  it("defaults to five nodes and makes none for zero", () => {
    expect(createGraph(mulberry32(1)).nodes).toHaveLength(5);
    expect(createGraph(mulberry32(1), 0).nodes).toHaveLength(0);
  });

  it("is reproducible for the same seed and differs for another seed", () => {
    expect(createGraph(mulberry32(5), 9)).toEqual(createGraph(mulberry32(5), 9));
    expect(createGraph(mulberry32(5), 9)).not.toEqual(createGraph(mulberry32(6), 9));
  });

  it("keeps ids unique and nextId ahead of them", () => {
    const graph = createGraph(mulberry32(3), 6);
    const ids = [...graph.nodes.map((n) => n.id), ...graph.edges.map((e) => e.id)];
    expect(new Set(ids).size).toBe(ids.length);
    expect(graph.nextId).toBeGreaterThan(Math.max(...ids));
  });

  it("stops when the lattice has no room left", () => {
    const tiny: Lattice = {
      sites: [
        [0, 0, 0],
        [1, 0, 0],
      ],
      neighbors: [[1], [0]],
    };
    expect(createGraph(mulberry32(1), 5, tiny).nodes).toHaveLength(2);
  });
});

describe("growGraph", () => {
  it("is deterministic per seed and differs for another seed", () => {
    expect(grow(11, 30)).toEqual(grow(11, 30));
    expect(grow(11, 30)).not.toEqual(grow(12, 30));
  });

  it("adds one node and one to three edges below the cap, all touching the new node", () => {
    const rng = mulberry32(21);
    let graph = createGraph(rng, 5);
    for (let i = 0; i < 30; i++) {
      const before = graph;
      const step = growGraph(before, rng, 5000 + i);
      graph = step.graph;
      expect(graph.nodes.length - before.nodes.length).toBe(1);
      const added = must(step.added);
      const newNode = must(graph.nodes.find((n) => n.id === added.node));
      expect(newNode.bornAt).toBe(5000 + i);
      const newEdges = graph.edges.filter((e) => !before.edges.some((o) => o.id === e.id));
      expect(newEdges.map((e) => e.id)).toEqual(added.edges);
      expect(newEdges.length).toBeGreaterThanOrEqual(1);
      expect(newEdges.length).toBeLessThanOrEqual(3);
      for (const e of newEdges) {
        expect(e.bornAt).toBe(5000 + i);
        expect(e.from === newNode.id || e.to === newNode.id).toBe(true);
      }
      expect(step.removed).toEqual({ nodes: [], edges: [] });
      expect(graphConnected(graph)).toBe(true);
    }
  });

  it("joins the new node to its parent first, the parent being a node it neighbours", () => {
    const rng = mulberry32(4);
    const before = createGraph(rng, 5);
    const { graph, added } = growGraph(before, rng, 10);
    const first = must(graph.edges.find((e) => e.id === must(added).edges[0]));
    expect(first.to).toBe(must(added).node);
    expect(before.nodes.some((n) => n.id === first.from)).toBe(true);
  });

  it("only ever joins neighbouring sites and never repeats an edge or a site, in 300 steps", () => {
    const rng = mulberry32(99);
    let graph = createGraph(rng, 5);
    for (let i = 0; i < 300; i++) {
      graph = growGraph(graph, rng, i).graph;
      expectValid(graph);
      expect(graph.nodes.length).toBeLessThanOrEqual(GRAPH_DEFAULTS.maxNodes);
      expect(graph.nodes.some((n) => n.site === 0)).toBe(true);
      const ids = new Set(graph.nodes.map((n) => n.id));
      expect(graph.edges.every((e) => ids.has(e.from) && ids.has(e.to))).toBe(true);
    }
  });

  it("holds the node count at the cap and reports what it removed", () => {
    const cap = GRAPH_DEFAULTS.maxNodes;
    const rng = mulberry32(8);
    let graph = createGraph(rng, 5);
    let sawRemoval = false;
    for (let i = 0; i < 150; i++) {
      const before = graph;
      const step = growGraph(graph, rng, i);
      graph = step.graph;
      const ids = new Set(graph.nodes.map((n) => n.id));
      if (step.removed.nodes.length > 0) {
        sawRemoval = true;
        expect(before.nodes).toHaveLength(cap);
        expect(graph.nodes).toHaveLength(cap);
        expect(step.removed.nodes.every((id) => !ids.has(id))).toBe(true);
        const edgeIds = new Set(graph.edges.map((e) => e.id));
        expect(step.removed.edges.every((id) => !edgeIds.has(id))).toBe(true);
        const gone = before.edges.filter((e) => !edgeIds.has(e.id)).map((e) => e.id);
        expect(gone.sort()).toEqual([...step.removed.edges].sort());
      }
    }
    expect(sawRemoval).toBe(true);
    expect(graph.nodes).toHaveLength(cap);
  });

  it("frees a removed node's site so it can be used again", () => {
    const rng = mulberry32(13);
    let graph = createGraph(rng, 5);
    const used = new Set<number>();
    for (let i = 0; i < 200; i++) {
      graph = growGraph(graph, rng, i).graph;
      for (const n of graph.nodes) used.add(n.site);
    }
    // Over time more sites are visited than the cap allows at once.
    expect(used.size).toBeGreaterThan(GRAPH_DEFAULTS.maxNodes);
  });

  const star = (): KnowledgeGraph => ({
    nodes: [0, 1, 2, 3].map((site, id) => ({
      id,
      site,
      position: must(sites[site]),
      bornAt: id * 10,
    })),
    edges: [1, 2, 3].map((to) => ({ id: 10 + to, from: 0, to, bornAt: 0 })),
    nextId: 20,
  });

  it("removes the oldest node of degree one or less, never the centre", () => {
    // Node 0 (centre) is oldest and the hub; 1, 2, 3 are leaves, node 1 the oldest of them.
    const step = growGraph(star(), mulberry32(1), 100, { maxNodes: 4 });
    expect(step.removed.nodes).toEqual([1]);
    expect(step.removed.edges).toEqual([11]);
    expect(step.graph.nodes.some((n) => n.id === 1)).toBe(false);
    expect(step.graph.nodes).toHaveLength(4);
  });

  it("picks the oldest leaf by birth time rather than listing order, ties by lower id", () => {
    const graph = star();
    const shuffled: KnowledgeGraph = {
      ...graph,
      nodes: [graph.nodes[0], graph.nodes[3], graph.nodes[2], graph.nodes[1]].map((n, i) => ({
        ...must(n),
        bornAt: i === 0 ? 0 : 50 - i * 10,
      })) as KnowledgeGraph["nodes"],
    };
    // Birth times: node 0 -> 0, node 3 -> 40, node 2 -> 30, node 1 -> 20. Oldest leaf: node 1.
    expect(growGraph(shuffled, mulberry32(1), 100, { maxNodes: 4 }).removed.nodes).toEqual([1]);
    const tied: KnowledgeGraph = {
      ...graph,
      nodes: graph.nodes.map((n) => ({ ...n, bornAt: 5 })).reverse(),
    };
    expect(growGraph(tied, mulberry32(1), 100, { maxNodes: 4 }).removed.nodes).toEqual([1]);
  });

  it("prefers a leaf over an older node that has several links", () => {
    const at = (id: number, bornAt: number) => ({
      id,
      site: id,
      position: must(sites[id]),
      bornAt,
    });
    const graph: KnowledgeGraph = {
      // Node 1 is the oldest non-centre node but has three links; node 2 is the only leaf.
      nodes: [at(0, 0), at(1, 1), at(2, 5), at(3, 3)],
      edges: [
        { id: 10, from: 0, to: 1, bornAt: 0 },
        { id: 11, from: 1, to: 2, bornAt: 0 },
        { id: 12, from: 1, to: 3, bornAt: 0 },
        { id: 13, from: 0, to: 3, bornAt: 0 },
      ],
      nextId: 20,
    };
    const step = growGraph(graph, mulberry32(1), 100, { maxNodes: 4 });
    expect(step.removed.nodes).toEqual([2]);
    expect(step.removed.edges).toEqual([11]);
  });

  it("breaks an age tie between leaves by the lower id in either listing order", () => {
    const leaf = (id: number) => ({ id, site: id, position: must(sites[id]), bornAt: 7 });
    const edges = [
      { id: 10, from: 0, to: 1, bornAt: 0 },
      { id: 11, from: 0, to: 2, bornAt: 0 },
    ];
    const centre = { id: 0, site: 0, position: must(sites[0]), bornAt: 0 };
    for (const order of [
      [1, 2],
      [2, 1],
    ]) {
      const graph: KnowledgeGraph = {
        nodes: [centre, ...order.map(leaf)],
        edges,
        nextId: 20,
      };
      expect(growGraph(graph, mulberry32(1), 100, { maxNodes: 3 }).removed.nodes).toEqual([1]);
    }
  });

  it("links a new node to its nearest neighbours first when it makes extra links", () => {
    // The new site 4 is next to sites 0..3 (distances 1, sqrt 2, sqrt 10 and 1 from it).
    const lattice: Lattice = {
      sites: [
        [0, 0, 0],
        [1, 0, 0],
        [0, 3, 0],
        [0, 0, 2],
        [0, 0, 1],
      ],
      neighbors: [[4], [4], [4], [4], [0, 1, 2, 3]],
    };
    const node = (id: number) => ({ id, site: id, position: must(lattice.sites[id]), bornAt: 0 });
    const graph: KnowledgeGraph = {
      nodes: [0, 1, 2, 3].map(node),
      edges: [],
      nextId: 10,
    };
    const run = (extraDraw: number) => {
      const seq = [0, 0, extraDraw];
      const { graph: next, added } = growGraph(graph, () => seq.shift() ?? 0, 1, {
        lattice,
        maxNodes: 10,
      });
      return must(added).edges.map((id) => must(next.edges.find((e) => e.id === id)).from);
    };
    expect(run(0.1)).toEqual([0]);
    expect(run(0.5)).toEqual([0, 3]);
    expect(run(0.99)).toEqual([0, 3, 1]);
  });

  it("removes the oldest non-centre node when none has degree one or less", () => {
    const cycle: KnowledgeGraph = {
      nodes: [0, 1, 2].map((site, id) => ({ id, site, position: must(sites[site]), bornAt: id })),
      edges: [
        { id: 10, from: 0, to: 1, bornAt: 0 },
        { id: 11, from: 1, to: 2, bornAt: 0 },
        { id: 12, from: 0, to: 2, bornAt: 0 },
      ],
      nextId: 20,
    };
    const step = growGraph(cycle, mulberry32(1), 100, { maxNodes: 3 });
    expect(step.removed.nodes).toEqual([1]);
    expect([...step.removed.edges].sort()).toEqual([10, 11]);
    expect(step.graph.nodes.some((n) => n.site === 0)).toBe(true);
  });

  it("does not remove anything one below the cap", () => {
    const rng = mulberry32(3);
    const graph = createGraph(rng, 5);
    const step = growGraph(graph, rng, 1, { maxNodes: 6 });
    expect(step.removed).toEqual({ nodes: [], edges: [] });
    expect(step.graph.nodes).toHaveLength(6);
  });

  it("only removes, without adding, when no node has a free neighbouring site", () => {
    const pair: Lattice = {
      sites: [
        [0, 0, 0],
        [1, 0, 0],
      ],
      neighbors: [[1], [0]],
    };
    const full: KnowledgeGraph = {
      nodes: [
        { id: 0, site: 0, position: [0, 0, 0], bornAt: 0 },
        { id: 1, site: 1, position: [1, 0, 0], bornAt: 1 },
      ],
      edges: [{ id: 2, from: 0, to: 1, bornAt: 1 }],
      nextId: 3,
    };
    const step = growGraph(full, mulberry32(1), 5, { lattice: pair, maxNodes: 10 });
    expect(step.added).toBeNull();
    expect(step.removed).toEqual({ nodes: [1], edges: [2] });
    expect(step.graph.nodes).toHaveLength(1);
    // The next call can add again.
    const next = growGraph(step.graph, mulberry32(1), 6, { lattice: pair, maxNodes: 10 });
    expect(next.added).not.toBeNull();
    expect(next.graph.nodes).toHaveLength(2);
  });

  it("leaves a lone centre alone when there is nothing it can remove", () => {
    const solo: Lattice = { sites: [[0, 0, 0]], neighbors: [[]] };
    const graph: KnowledgeGraph = {
      nodes: [{ id: 0, site: 0, position: [0, 0, 0], bornAt: 0 }],
      edges: [],
      nextId: 1,
    };
    const step = growGraph(graph, mulberry32(1), 5, { lattice: solo });
    expect(step.graph).toEqual(graph);
    expect(step.removed).toEqual({ nodes: [], edges: [] });
    expect(step.added).toBeNull();
  });

  it("does not mutate its argument", () => {
    const rng = mulberry32(31);
    const graph = createGraph(rng, 5);
    const snapshot = structuredClone(graph);
    const frozen = Object.freeze({
      ...graph,
      nodes: Object.freeze(graph.nodes.map((n) => Object.freeze({ ...n }))),
      edges: Object.freeze(graph.edges.map((e) => Object.freeze({ ...e }))),
    }) as KnowledgeGraph;
    growGraph(frozen, rng, 1);
    expect(graph).toEqual(snapshot);
    const full = grow(31, 80);
    const fullSnapshot = structuredClone(full);
    growGraph(full, rng, 99999);
    expect(full).toEqual(fullSnapshot);
  });

  it("adds extra links to nearby nodes, up to two, nearest first", () => {
    // Over many seeds both zero and two extra links happen, never more.
    const counts = new Set<number>();
    for (let seed = 1; seed <= 200; seed++) {
      const g = grow(seed, 25);
      const rng = mulberry32(seed + 1000);
      const { added } = growGraph(g, rng, 1);
      counts.add(must(added).edges.length);
    }
    expect([...counts].sort()).toEqual([1, 2, 3]);
  });

  describe("preferential attachment", () => {
    // Centre (degree 3) and three leaves on shell-1 sites, all with free neighbours.
    const parentOf = (first: number) => {
      const { graph, added } = growGraph(star(), firstThen(first), 1);
      return must(graph.edges.find((e) => e.id === must(added).edges[0])).from;
    };

    it("picks the hub when the draw falls in the hub's share", () => {
      expect(parentOf(0)).toBe(0);
      expect(parentOf(0.49)).toBe(0);
    });

    it("picks a leaf when the draw falls in a leaf's share", () => {
      expect(parentOf(0.5)).toBe(1);
      expect(parentOf(0.7)).toBe(2);
      expect(parentOf(0.9)).toBe(3);
    });

    it("favours the hub over any single leaf across many seeds", () => {
      const counts = new Map<number, number>();
      for (let seed = 1; seed <= 400; seed++) {
        const { graph, added } = growGraph(star(), mulberry32(seed), 1);
        const from = must(graph.edges.find((e) => e.id === must(added).edges[0])).from;
        counts.set(from, (counts.get(from) ?? 0) + 1);
      }
      const hub = counts.get(0) ?? 0;
      for (const leaf of [1, 2, 3]) expect(hub).toBeGreaterThan(counts.get(leaf) ?? 0);
    });

    it("only considers nodes that still have a free neighbouring site", () => {
      // Lattice of three sites in a row: 0 - 1 - 2. Nodes on 0 and 1; only node 1 can grow.
      const row: Lattice = {
        sites: [
          [0, 0, 0],
          [1, 0, 0],
          [2, 0, 0],
        ],
        neighbors: [[1], [0, 2], [1]],
      };
      const g: KnowledgeGraph = {
        nodes: [
          { id: 0, site: 0, position: [0, 0, 0], bornAt: 0 },
          { id: 1, site: 1, position: [1, 0, 0], bornAt: 0 },
        ],
        edges: [{ id: 2, from: 0, to: 1, bornAt: 0 }],
        nextId: 3,
      };
      for (const u of [0, 0.3, 0.99]) {
        const { graph, added } = growGraph(g, firstThen(u), 1, { lattice: row, maxNodes: 10 });
        const parent = must(graph.edges.find((e) => e.id === must(added).edges[0])).from;
        expect(parent).toBe(1);
        expect(must(graph.nodes.find((n) => n.id === must(added).node)).site).toBe(2);
      }
    });

    it("chooses among the parent's free sites using the second draw", () => {
      // The centre's free neighbours are shell-1 sites 4..12 once 1..3 are taken.
      const draws = [0, 0.99].map((second) => {
        const seq = [0, second, 0.1];
        const rng = () => seq.shift() ?? 0;
        const { graph, added } = growGraph(star(), rng, 1);
        return must(graph.nodes.find((n) => n.id === must(added).node)).site;
      });
      expect(draws[0]).toBeLessThan(must(draws[1]));
    });
  });

  it("grows hubs: after many steps some node has a clearly larger degree than average", () => {
    const d = [...degrees(grow(5, 100)).values()];
    const avg = d.reduce((s, v) => s + v, 0) / d.length;
    expect(Math.max(...d)).toBeGreaterThan(avg * 1.8);
  });
});

describe("degrees", () => {
  it("counts edges per node, including nodes with none", () => {
    const d = degrees({
      nodes: [0, 1, 2].map((id) => ({ id, site: id, position: [0, 0, 0], bornAt: 0 })),
      edges: [{ id: 3, from: 0, to: 1, bornAt: 0 }],
      nextId: 4,
    });
    expect([...d.entries()]).toEqual([
      [0, 1],
      [1, 1],
      [2, 0],
    ]);
  });
});
