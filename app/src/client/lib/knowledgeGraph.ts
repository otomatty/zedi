type Site = readonly [i: number, j: number];
/** A random draw in the half-open interval [0, 1). */
export type Rng = () => number;

/** Drawing dimensions and the distance between adjacent sites. */
export interface LatticeOptions {
  width: number;
  height: number;
  spacing: number;
}

/** A grid index and its location in drawing coordinates. */
export interface LatticePoint {
  site: Site;
  x: number;
  y: number;
}

/** Safe rectangle for the illustration in drawing coordinates. */
export interface NetworkFrame {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Biases controlling the network's branching and link density. */
export interface NetworkShape {
  hubBias: number;
  tipBias: number;
  extraLinkChance: number;
}

/** Dimensions and growth parameters for the triangular network. */
interface NetworkOptions extends Pick<LatticeOptions, "width" | "height"> {
  seed: number;
  shape?: NetworkShape;
}

/** A lattice site occupied by the network. */
export interface NetworkNode extends LatticePoint {
  id: number;
  order: number;
  degree: number;
  hub: boolean;
}

/** A link from an earlier node to a newly occupied site. */
export interface NetworkEdge {
  id: number;
  from: number;
  to: number;
  order: number;
}

/** Composition and growth settings for the authentication backdrop. */
export const NETWORK_DEFAULTS = {
  width: 860,
  height: 800,
  spacing: 24,
  frame: { x: 60, y: 112, width: 740, height: 630 },
} as const;

/** Default growth duration, acceleration, and zoom settings. */
export const NETWORK_MOTION = {
  duration: 8.5,
  acceleration: 4.5,
  stops: 6,
  maxZoom: 3,
} as const;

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

/** Samples the shape separately from the decisions made during growth. */
export function shapeFor(seed: number): NetworkShape {
  const rng = mulberry32(seed ^ 0x9e3779b9);
  return { hubBias: 2 * rng(), tipBias: 0.85 * rng(), extraLinkChance: 0.15 + 0.35 * rng() };
}

/** The six adjacent sites of a point on the staggered grid. */
export function latticeNeighbors([i, j]: Site): Site[] {
  const left = i - 1 + (j & 1);
  return [
    [i - 1, j],
    [i + 1, j],
    [left, j - 1],
    [left + 1, j - 1],
    [left, j + 1],
    [left + 1, j + 1],
  ];
}

/** Covers the view with complete rows, including the first point past each edge. */
export function latticePoints({
  width = NETWORK_DEFAULTS.width,
  height = NETWORK_DEFAULTS.height,
  spacing = NETWORK_DEFAULTS.spacing,
}: Partial<LatticeOptions> = {}): LatticePoint[] {
  const rowHeight = (spacing * Math.sqrt(3)) / 2;
  const lastRow = Math.ceil(height / rowHeight);
  if (
    !Number.isSafeInteger(lastRow) ||
    !Number.isSafeInteger(Math.ceil(width / spacing)) ||
    !Number.isFinite(spacing) ||
    spacing <= 0
  ) {
    return [];
  }
  const points: LatticePoint[] = [];
  for (let j = 0; j <= lastRow; j++) {
    const offset = (j & 1) * 0.5;
    const lastColumn = Math.ceil(width / spacing - offset);
    for (let i = offset ? -1 : 0; i <= lastColumn; i++) {
      points.push({ site: [i, j], x: (i + offset) * spacing, y: j * rowHeight });
    }
  }
  return points;
}

/** Returns the index of a candidate, favouring higher degree when hubBias is positive. */
export function selectParent(degrees: readonly number[], rng: Rng, hubBias: number): number {
  const weights = degrees.map((degree) => (degree + 1) ** hubBias);
  let draw = rng() * weights.reduce((total, weight) => total + weight, 0);
  for (const [index, weight] of weights.entries()) {
    draw -= weight;
    if (draw < 0) return index;
  }
  return weights.length - 1;
}

function distanceFrom(x: number, y: number) {
  return (point: LatticePoint) => (point.x - x) ** 2 + (point.y - y) ** 2;
}

function nearest(points: readonly LatticePoint[], distance: (point: LatticePoint) => number) {
  return points.reduce<LatticePoint | undefined>(
    (best, point) => (best && distance(best) <= distance(point) ? best : point),
    undefined,
  );
}

function componentRoots(unoccupied: ReadonlyMap<string, LatticePoint>, root: LatticePoint) {
  const unvisited = new Map(unoccupied);
  const distance = distanceFrom(root.x, root.y);
  const roots: LatticePoint[] = [];
  for (const [key, point] of unvisited) {
    const component = [point];
    unvisited.delete(key);
    for (const current of component) {
      for (const site of latticeNeighbors(current.site)) {
        const key = site.join();
        const neighbor = unvisited.get(key);
        if (neighbor) {
          component.push(neighbor);
          unvisited.delete(key);
        }
      }
    }
    const start = nearest(component, distance);
    if (start && start !== root) roots.push(start);
  }
  return roots.sort((a, b) => distance(a) - distance(b));
}

/** Occupies every supplied site, opening disconnected components as the graph grows. */
export function buildNetwork(
  sites: readonly LatticePoint[],
  {
    width = NETWORK_DEFAULTS.width,
    height = NETWORK_DEFAULTS.height,
    seed = 1804,
    shape = shapeFor(seed),
  }: Partial<NetworkOptions> = {},
  rng = mulberry32(seed),
): { nodes: NetworkNode[]; edges: NetworkEdge[] } {
  const { hubBias, tipBias, extraLinkChance } = shape;
  const nodes: NetworkNode[] = [];
  const edges: NetworkEdge[] = [];
  const unoccupied = new Map(sites.map((point) => [point.site.join(), point]));
  const root = nearest([...unoccupied.values()], distanceFrom(width / 2, height / 2));
  if (!root) return { nodes, edges };

  const roots = componentRoots(unoccupied, root);
  const componentCount = roots.length + 1;
  const total = unoccupied.size;
  let nextComponent = 0;

  const occupied = new Map<string, NetworkNode>();
  // Insertion order keeps the newest eligible tip at the end of the frontier.
  const frontier = new Map<string, { node: NetworkNode; sites: LatticePoint[] }>();
  function addNode(point: LatticePoint): NetworkNode {
    const order = nodes.length;
    const node = { ...point, id: order, order, degree: 0, hub: false };
    nodes.push(node);
    const key = point.site.join();
    unoccupied.delete(key);
    occupied.set(key, node);

    const sites: LatticePoint[] = [];
    for (const neighbor of latticeNeighbors(point.site)) {
      const key = neighbor.join();
      const available = unoccupied.get(key);
      if (available) sites.push(available);
      const candidate = frontier.get(key);
      if (candidate) {
        candidate.sites = candidate.sites.filter((site) => site !== point);
        if (candidate.sites.length === 0) frontier.delete(key);
      }
    }
    if (sites.length > 0) frontier.set(key, { node, sites });
    return node;
  }

  function connect(from: NetworkNode, to: NetworkNode) {
    edges.push({ id: edges.length, from: from.id, to: to.id, order: to.order });
    from.degree++;
    to.degree++;
  }

  function growFrom(parent: NetworkNode, site: LatticePoint) {
    const node = addNode(site);
    connect(parent, node);
    for (const site of latticeNeighbors(node.site)) {
      if (node.degree === 3) break;
      const other = occupied.get(site.join());
      if (other && other !== parent && rng() < extraLinkChance) connect(other, node);
    }
  }

  addNode(root);
  while (unoccupied.size > 0) {
    const nextRoot = roots[nextComponent];
    const startAt = (total * 0.7 * (nextComponent + 1)) / componentCount;
    if (nextRoot && (nodes.length >= startAt || frontier.size === 0)) {
      addNode(nextRoot);
      nextComponent++;
      continue;
    }
    const candidates = [...frontier.values()];
    const parentIndex =
      rng() < tipBias
        ? candidates.length - 1
        : selectParent(
            candidates.map(({ node }) => node.degree),
            rng,
            hubBias,
          );
    const parent = candidates[parentIndex];
    if (!parent) break;
    const site = parent.sites[Math.floor(rng() * parent.sites.length)];
    if (!site) break;
    growFrom(parent.node, site);
  }

  const hubCount = Math.max(4, Math.round(nodes.length / 40));
  const ranked = [...nodes].sort((a, b) => b.degree - a.degree || a.order - b.order);
  for (const node of ranked.slice(0, hubCount)) node.hub = true;
  return { nodes, edges };
}

interface GrowthOptions {
  duration: number;
  acceleration: number;
}

/** Birth times in seconds, obtained by inverting exponential growth. */
export function growthSchedule(
  count: number,
  {
    duration = NETWORK_MOTION.duration,
    acceleration = NETWORK_MOTION.acceleration,
  }: Partial<GrowthOptions> = {},
): number[] {
  if (acceleration === 0)
    return Array.from({ length: count }, (_, order) => (duration * order) / count);
  const growth = Math.expm1(acceleration);
  return Array.from(
    { length: count },
    (_, order) => (duration / acceleration) * Math.log1p((order * growth) / count),
  );
}

interface ZoomOptions extends Pick<LatticeOptions, "width" | "height"> {
  frame: NetworkFrame;
  duration: number;
  stops: number;
  maxZoom: number;
}

/** Fits every node born by the next stop at the current stop's scale. */
export function zoomStops(
  { nodes }: { nodes: readonly NetworkNode[] },
  times: readonly number[],
  options: Partial<ZoomOptions> = {},
): { at: number; scale: number }[] {
  const { duration, stops, maxZoom, width, height, frame } = {
    ...NETWORK_DEFAULTS,
    ...NETWORK_MOTION,
    ...options,
  };
  const cx = width / 2;
  const cy = height / 2;
  const right = frame.x + frame.width - cx;
  const bottom = frame.y + frame.height - cy;
  const left = cx - frame.x;
  const top = cy - frame.y;
  const maxScale = ({ x, y }: LatticePoint) => {
    const dx = x - cx;
    const dy = y - cy;
    return Math.min(
      dx === 0 ? Infinity : dx < 0 ? left / -dx : right / dx,
      dy === 0 ? Infinity : dy < 0 ? top / -dy : bottom / dy,
    );
  };
  return Array.from({ length: stops }, (_, index) => {
    const at = index / (stops - 1);
    if (index === stops - 1) return { at, scale: 1 };
    const until = ((index + 1) / (stops - 1)) * duration;
    const scale = nodes.reduce((limit, node) => {
      const birth = times[node.order];
      return birth !== undefined && birth <= until ? Math.min(limit, maxScale(node)) : limit;
    }, maxZoom);
    return { at, scale: Math.max(1, scale) };
  });
}
