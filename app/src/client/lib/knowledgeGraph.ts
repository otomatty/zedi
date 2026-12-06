/**
 * A growing graph of "knowledge" nodes, kept apart from any drawing code. Nodes sit only on the
 * vertices of nested golden-ratio polyhedra (a lattice), and edges join only neighbouring
 * vertices, so the network always looks like a geometric figure. New nodes attach to
 * well-connected ones (preferential attachment), so hubs form. All randomness comes from a
 * seeded generator: the same seed always grows the same graph.
 * 「知識がつながっていく」過程のモデル。ノードは黄金比の入れ子の多面体の頂点（格子）にだけ置き、
 * 辺は隣り合う頂点の間にだけ作る。乱数は種から作る決定的なものだけを使う。
 */

export type Vec3 = readonly [number, number, number];
/** Returns a number in [0, 1). / [0, 1) の乱数を返す。 */
export type Rng = () => number;

export interface GraphNode {
  id: number;
  /** Index of the lattice site the node sits on. / 置かれている格子点の番号。 */
  site: number;
  position: Vec3;
  /** Time the node appeared (ms, the caller's clock). / 生まれた時刻。 */
  bornAt: number;
}

export interface GraphEdge {
  id: number;
  /** For the edge to a new node's parent, `from` is the parent. / 親への辺では from が親。 */
  from: number;
  to: number;
  bornAt: number;
}

export interface KnowledgeGraph {
  nodes: readonly GraphNode[];
  edges: readonly GraphEdge[];
  /** The next unused id (nodes and edges share one counter). / 次に使う id。 */
  nextId: number;
}

/** Lattice sites and, for each, the sites next to it. / 格子点と、それぞれの隣。 */
export interface Lattice {
  sites: readonly Vec3[];
  neighbors: readonly (readonly number[])[];
}

export interface GraphOptions {
  /** The most nodes the graph holds. / ノード数の上限。 */
  maxNodes: number;
  lattice: Lattice;
}

const PHI = (1 + Math.sqrt(5)) / 2;
/** Number of sites in the centre, icosahedron, dodecahedron and icosidodecahedron shells. */
export const SHELL_SIZES: readonly number[] = [1, 12, 20, 30];
/** Default radius of each shell. / 殻ごとの既定の半径。 */
export const SHELL_RADII: readonly number[] = [0, 1, 1.7, 2.4];
/** The most extra links (beyond the parent) a new node makes. / 親以外への辺の最大数。 */
const MAX_EXTRA_LINKS = 2;
/** Distances this close are treated as equal. / この差までは同じ距離とみなす。 */
const EPSILON = 1e-6;

/** Cyclic permutations of a triple. / 3 つ組の巡回置換。 */
function cyclic([a, b, c]: Vec3): Vec3[] {
  return [
    [a, b, c],
    [c, a, b],
    [b, c, a],
  ];
}

/** Every sign combination of a triple (zeros are not doubled). / 符号のすべての組み合わせ。 */
function signed([a, b, c]: Vec3): Vec3[] {
  const choices = (v: number) => (v === 0 ? [0] : [v, -v]);
  const out: Vec3[] = [];
  for (const x of choices(a))
    for (const y of choices(b)) for (const z of choices(c)) out.push([x, y, z]);
  return out;
}

/** Corners of one family, with each cyclic permutation and sign. / 1 つの族の頂点。 */
function family(seeds: readonly Vec3[]): Vec3[] {
  const seen = new Set<string>();
  return seeds
    .flatMap((seed) => cyclic(seed).flatMap(signed))
    .filter((p) => {
      const key = p.map((v) => v.toFixed(9)).join(",");
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

function normalized(points: readonly Vec3[], radius: number): Vec3[] {
  return points.map(([x, y, z]) => {
    const k = radius / Math.hypot(x, y, z);
    return [x * k, y * k, z * k];
  });
}

/**
 * The lattice sites: the centre, then the 12 corners of an icosahedron, the 20 of a dodecahedron
 * and the 30 of an icosidodecahedron, each shell scaled to its radius. Deterministic.
 * 格子点: 中心、正二十面体、正十二面体、二十・十二面体の頂点を、殻ごとの半径に合わせて並べる。
 */
export function latticeSites(radii: readonly number[] = SHELL_RADII): readonly Vec3[] {
  const [, r1 = 1, r2 = 1.7, r3 = 2.4] = radii;
  const icosahedron = family([[0, 1, PHI]]);
  const dodecahedron = family([
    [1, 1, 1],
    [0, 1 / PHI, PHI],
  ]);
  const icosidodecahedron = family([
    [0, 0, PHI],
    [1 / 2, PHI / 2, (PHI * PHI) / 2],
  ]);
  return [
    [0, 0, 0],
    ...normalized(icosahedron, r1),
    ...normalized(dodecahedron, r2),
    ...normalized(icosidodecahedron, r3),
  ];
}

/** The shell (0 to 3) of a site index. / 格子点の番号から殻（0〜3）を求める。 */
export function shellOf(site: number): number {
  let end = 0;
  for (let shell = 0; shell < SHELL_SIZES.length; shell++) {
    end += SHELL_SIZES[shell] ?? 0;
    if (site < end) return shell;
  }
  return SHELL_SIZES.length - 1;
}

const distance = (a: Vec3, b: Vec3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** The nearest sites (ties included) among `candidates`. / 候補のうち最も近い点（同率を含む）。 */
function nearest(sites: readonly Vec3[], from: number, candidates: readonly number[]): number[] {
  const origin = sites[from];
  if (!origin || candidates.length === 0) return [];
  const gaps = candidates.map((c) => distance(origin, sites[c] ?? origin));
  const best = Math.min(...gaps);
  return candidates.filter((_, i) => (gaps[i] ?? Infinity) <= best + EPSILON);
}

/**
 * Who is next to whom: a site's nearest sites in its own shell, plus its nearest sites in the
 * shell above and the shell below. The relation is made symmetric.
 * 隣の関係: 同じ殻の最近傍と、内側・外側の殻の最近傍。対称にして返す。
 */
export function siteNeighbors(sites: readonly Vec3[]): readonly (readonly number[])[] {
  const bySite = sites.map(() => new Set<number>());
  const inShell = (shell: number) => sites.map((_, i) => i).filter((i) => shellOf(i) === shell);
  sites.forEach((_, site) => {
    const shell = shellOf(site);
    for (const other of [shell - 1, shell, shell + 1]) {
      const candidates = inShell(other).filter((i) => i !== site);
      for (const n of nearest(sites, site, candidates)) {
        bySite[site]?.add(n);
        bySite[n]?.add(site);
      }
    }
  });
  return bySite.map((set) => [...set].sort((a, b) => a - b));
}

/** The default lattice, built once. / 既定の格子（一度だけ作る）。 */
export const DEFAULT_LATTICE: Lattice = (() => {
  const sites = latticeSites();
  return { sites, neighbors: siteNeighbors(sites) };
})();

export const GRAPH_DEFAULTS: Readonly<GraphOptions> = {
  maxNodes: 44,
  lattice: DEFAULT_LATTICE,
};

/** Deterministic generator from a 32-bit seed (mulberry32). / 種から作る決定的な乱数。 */
export function mulberry32(seed: number): Rng {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Number of edges at each node, including nodes with none. / 各ノードの次数。 */
export function degrees(graph: KnowledgeGraph): Map<number, number> {
  const result = new Map<number, number>(graph.nodes.map((n) => [n.id, 0]));
  for (const e of graph.edges) {
    result.set(e.from, (result.get(e.from) ?? 0) + 1);
    result.set(e.to, (result.get(e.to) ?? 0) + 1);
  }
  return result;
}

/** Free neighbouring sites of a site, in ascending order. / 空いている隣の格子点。 */
function freeNeighbors(lattice: Lattice, site: number, taken: ReadonlySet<number>): number[] {
  return (lattice.neighbors[site] ?? []).filter((s) => !taken.has(s));
}

/** Picks a node with probability proportional to its degree (at least 1). / 次数に比例して選ぶ。 */
function pickParent(
  candidates: readonly GraphNode[],
  deg: Map<number, number>,
  rng: Rng,
): GraphNode {
  const weight = (n: GraphNode) => Math.max(deg.get(n.id) ?? 0, 1);
  const total = candidates.reduce((sum, n) => sum + weight(n), 0);
  const target = rng() * total;
  let acc = 0;
  for (const n of candidates) {
    acc += weight(n);
    if (target < acc) return n;
  }
  throw new Error("cannot pick a parent without candidates");
}

interface Placement {
  graph: KnowledgeGraph;
  added: { node: number; edges: number[] };
}

/**
 * Puts one node on a free site next to a parent, with an edge to the parent and up to
 * `maxExtra` more to neighbouring nodes. Returns null when no node has a free neighbour.
 * 親の空いている隣の格子点に 1 つ置く。空きがなければ null。
 */
function attach(
  graph: KnowledgeGraph,
  rng: Rng,
  now: number,
  lattice: Lattice,
  maxExtra: number,
): Placement | null {
  const taken = new Set(graph.nodes.map((n) => n.site));
  const candidates = graph.nodes.filter((n) => freeNeighbors(lattice, n.site, taken).length > 0);
  if (candidates.length === 0) return null;
  const parent = pickParent(candidates, degrees(graph), rng);
  const free = freeNeighbors(lattice, parent.site, taken);
  const site = free[Math.floor(rng() * free.length)] ?? free[0] ?? 0;
  const position = lattice.sites[site] ?? [0, 0, 0];
  let nextId = graph.nextId;
  const id = nextId++;
  const edges: GraphEdge[] = [{ id: nextId++, from: parent.id, to: id, bornAt: now }];
  const extra = Math.floor(rng() * (maxExtra + 1));
  const near = graph.nodes
    .filter((n) => n.id !== parent.id && (lattice.neighbors[site] ?? []).includes(n.site))
    .map((n) => ({ n, d: distance(n.position, position) }))
    .sort((a, b) => a.d - b.d || a.n.site - b.n.site)
    .slice(0, extra);
  for (const { n } of near) edges.push({ id: nextId++, from: n.id, to: id, bornAt: now });
  return {
    graph: {
      nodes: [...graph.nodes, { id, site, position, bornAt: now }],
      edges: [...graph.edges, ...edges],
      nextId,
    },
    added: { node: id, edges: edges.map((e) => e.id) },
  };
}

/** Starts with `count` connected nodes, beginning at the centre. / 中心から count 個の連結したノードを作る。 */
export function createGraph(
  rng: Rng,
  count = 5,
  lattice: Lattice = DEFAULT_LATTICE,
): KnowledgeGraph {
  let graph: KnowledgeGraph = { nodes: [], edges: [], nextId: 0 };
  if (count <= 0) return graph;
  graph = {
    nodes: [{ id: 0, site: 0, position: lattice.sites[0] ?? [0, 0, 0], bornAt: 0 }],
    edges: [],
    nextId: 1,
  };
  while (graph.nodes.length < count) {
    const next = attach(graph, rng, 0, lattice, 0);
    if (!next) break;
    graph = next.graph;
  }
  return graph;
}

export interface GrowResult {
  graph: KnowledgeGraph;
  /** Ids dropped to stay under the cap, for fading them out. / 取り除いた id。 */
  removed: { nodes: number[]; edges: number[] };
  /** The node added and its edges; null when there was no room. / 足したノードと辺。 */
  added: { node: number; edges: number[] } | null;
}

/** Picks the oldest node of degree <= 1, else the oldest; never the centre. / 取り除くノードを選ぶ。 */
function pickVictim(graph: KnowledgeGraph): GraphNode | null {
  const deg = degrees(graph);
  const pool = graph.nodes.filter((n) => n.site !== 0);
  const leaves = pool.filter((n) => (deg.get(n.id) ?? 0) <= 1);
  const list = leaves.length > 0 ? leaves : pool;
  if (list.length === 0) return null;
  return list.reduce((a, b) =>
    b.bornAt < a.bornAt || (b.bornAt === a.bornAt && b.id < a.id) ? b : a,
  );
}

function without(graph: KnowledgeGraph, victim: GraphNode): GrowResult {
  const edgeIds = graph.edges
    .filter((e) => e.from === victim.id || e.to === victim.id)
    .map((e) => e.id);
  return {
    graph: {
      nodes: graph.nodes.filter((n) => n.id !== victim.id),
      edges: graph.edges.filter((e) => !edgeIds.includes(e.id)),
      nextId: graph.nextId,
    },
    removed: { nodes: [victim.id], edges: edgeIds },
    added: null,
  };
}

/**
 * Adds one node (and 1 to 3 edges) on a free site next to a parent. At the cap the oldest weakly
 * connected node goes first. When no node has a free neighbour, only a removal happens. Returns
 * a new graph; the argument is left untouched. The first draw from `rng` picks the parent.
 * ノードを 1 つ足す（辺は 1〜3 本）。上限なら先に古い次数 1 以下のノードを外す。元の graph は変えない。
 */
export function growGraph(
  graph: KnowledgeGraph,
  rng: Rng,
  now: number,
  overrides: Partial<GraphOptions> = {},
): GrowResult {
  const { maxNodes, lattice } = { ...GRAPH_DEFAULTS, ...overrides };
  let current = graph;
  const removed = { nodes: [] as number[], edges: [] as number[] };
  const taken = () => new Set(current.nodes.map((n) => n.site));
  const hasRoom = () =>
    current.nodes.some((n) => freeNeighbors(lattice, n.site, taken()).length > 0);

  const roomy = hasRoom();
  if (current.nodes.length >= maxNodes || !roomy) {
    const victim = pickVictim(current);
    if (victim) {
      const step = without(current, victim);
      current = step.graph;
      removed.nodes.push(...step.removed.nodes);
      removed.edges.push(...step.removed.edges);
    }
    // No room anywhere: the removal alone makes room for the next call.
    if (!roomy) return { graph: current, removed, added: null };
  }
  const placed = attach(current, rng, now, lattice, MAX_EXTRA_LINKS);
  return { graph: placed?.graph ?? current, removed, added: placed?.added ?? null };
}
