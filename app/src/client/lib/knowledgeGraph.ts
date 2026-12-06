type Site = readonly [i: number, j: number];
type Rng = () => number;

interface LatticeOptions {
  width: number;
  height: number;
  spacing: number;
}

interface LatticePoint {
  site: Site;
  x: number;
  y: number;
}

/** Rectangle reserved for the logo in the drawing coordinates. */
interface KeepOut {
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
export interface NetworkOptions extends LatticeOptions {
  seed: number;
  count: number;
  fit: number;
  keepOut: KeepOut;
  hubCount: number;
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
export const NETWORK_DEFAULTS: Readonly<NetworkOptions> = {
  width: 860,
  height: 800,
  spacing: 36,
  seed: 1804,
  count: 150,
  fit: 0.74,
  keepOut: { x: 0, y: 0, width: 210, height: 145 },
  hubCount: 4,
};

/** Default growth duration, acceleration, and zoom settings. */
export const NETWORK_MOTION = {
  duration: 16.5,
  acceleration: 3,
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
  return { hubBias: 2 * rng(), tipBias: 0.85 * rng(), extraLinkChance: 0.5 * rng() };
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

type Ellipse = Pick<NetworkOptions, "width" | "height" | "fit">;

function ellipseRadius({ x, y }: LatticePoint, { width, height, fit }: Ellipse): number {
  return Math.hypot((x - width / 2) / ((width * fit) / 2), (y - height / 2) / ((height * fit) / 2));
}

function insideKeepOut({ x, y }: LatticePoint, keepOut: KeepOut): boolean {
  return (
    x >= keepOut.x &&
    x <= keepOut.x + keepOut.width &&
    y >= keepOut.y &&
    y <= keepOut.y + keepOut.height
  );
}

/** Grows a connected graph on the triangular lattice, starting at the allowed site nearest centre. */
export function buildNetwork(
  options: Partial<NetworkOptions> = {},
  rng = mulberry32(options.seed ?? NETWORK_DEFAULTS.seed),
): { nodes: NetworkNode[]; edges: NetworkEdge[] } {
  const settings = { ...NETWORK_DEFAULTS, ...options };
  const { width, height, spacing, count, keepOut, hubCount } = settings;
  const { hubBias, tipBias, extraLinkChance } = settings.shape ?? shapeFor(settings.seed);
  const nodes: NetworkNode[] = [];
  const edges: NetworkEdge[] = [];
  if (count <= 0) return { nodes, edges };

  const allowed = latticePoints({ width, height, spacing }).filter(
    (point) => ellipseRadius(point, settings) <= 1 && !insideKeepOut(point, keepOut),
  );
  const distance = ({ x, y }: LatticePoint) => Math.hypot(x - width / 2, y - height / 2);
  const root = allowed.reduce<LatticePoint | undefined>(
    (nearest, point) => (nearest && distance(nearest) <= distance(point) ? nearest : point),
    undefined,
  );
  if (!root) return { nodes, edges };

  const unoccupied = new Map(allowed.map((point) => [point.site.join(), point]));
  const occupied = new Map<string, NetworkNode>();
  function addNode(point: LatticePoint): NetworkNode {
    const order = nodes.length;
    const node = { ...point, id: order, order, degree: 0, hub: false };
    nodes.push(node);
    const key = point.site.join();
    unoccupied.delete(key);
    occupied.set(key, node);
    return node;
  }

  function connect(from: NetworkNode, to: NetworkNode) {
    edges.push({ id: edges.length, from: from.id, to: to.id, order: to.order });
    from.degree++;
    to.degree++;
  }

  addNode(root);
  while (nodes.length < count) {
    const candidates = nodes
      .map((node) => ({
        node,
        sites: latticeNeighbors(node.site).flatMap((site) => {
          const point = unoccupied.get(site.join());
          return point ? [point] : [];
        }),
      }))
      .filter(({ sites }) => sites.length > 0);
    if (candidates.length === 0) break;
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
    const node = addNode(site);
    connect(parent.node, node);
    for (const site of latticeNeighbors(node.site)) {
      if (node.degree === 3) break;
      const other = occupied.get(site.join());
      if (other && other !== parent.node && rng() < extraLinkChance) connect(other, node);
    }
  }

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

interface ZoomOptions extends Ellipse {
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
  const { duration, stops, maxZoom, width, height, fit } = {
    ...NETWORK_DEFAULTS,
    ...NETWORK_MOTION,
    ...options,
  };
  const ellipse = { width, height, fit };
  return Array.from({ length: stops }, (_, index) => {
    const at = index / (stops - 1);
    if (index === stops - 1) return { at, scale: 1 };
    const until = ((index + 1) / (stops - 1)) * duration;
    const radius = nodes.reduce((farthest, node) => {
      const birth = times[node.order];
      return birth !== undefined && birth <= until
        ? Math.max(farthest, ellipseRadius(node, ellipse))
        : farthest;
    }, 0);
    return { at, scale: Math.max(1, Math.min(maxZoom, 1 / radius)) };
  });
}
