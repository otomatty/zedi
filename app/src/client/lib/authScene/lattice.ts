const ROW_RATIO = 0.8660254;
const MIN_PITCH = 3.2;
const MAX_SITES = 90_000;
const TILE = 32;

/** パネル中央を原点とする格子と点ごとの値。 / The centered lattice and its per-site values. */
export interface Lattice {
  width: number;
  height: number;
  pitch: number;
  rowHeight: number;
  cols: number;
  rows: number;
  centerCol: number;
  centerRow: number;
  x: Float32Array;
  y: Float32Array;
  threshold: Float32Array;
  jitter: Float32Array;
  accentRoll: Float32Array;
}

/** 座標から決定的な乱数を得る。 / Hash two coordinates into a repeatable unit value. */
export function hash2(a: number, b: number, seed = 0): number {
  let hash = (Math.imul(a, 374761393) + Math.imul(b, 668265263) + seed) | 0;
  hash = Math.imul(hash ^ (hash >>> 13), 1274126177);
  return ((hash ^ (hash >>> 16)) >>> 0) / 4294967296;
}

/** Rank the least crowded sites first, including across the tile seams. */
export function blueNoiseRanks(size: number): Uint32Array {
  const count = size * size;
  const height = size * ROW_RATIO;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const energy = new Float32Array(count);
  const used = new Uint8Array(count);
  const rank = new Uint32Array(count);
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      const i = row * size + col;
      x[i] = col + (row & 1) * 0.5;
      y[i] = row * ROW_RATIO;
      energy[i] = hash2(col, row) * 1e-3;
    }
  }

  const spread = 2 * 1.9 * 1.9;
  for (let order = 0; order < count; order++) {
    let best = 0;
    let min = Infinity;
    for (let i = 0; i < count; i++) {
      const crowding = energy[i] as number;
      if (!used[i] && crowding < min) {
        min = crowding;
        best = i;
      }
    }
    used[best] = 1;
    rank[best] = order;
    for (let i = 0; i < count; i++) {
      const dx = Math.abs((x[i] as number) - (x[best] as number));
      const wrappedX = Math.min(dx, size - dx);
      if (wrappedX > 6) continue;
      const dy = Math.abs((y[i] as number) - (y[best] as number));
      const wrappedY = Math.min(dy, height - dy);
      if (wrappedY > 6) continue;
      energy[i] =
        (energy[i] as number) + Math.exp(-(wrappedX * wrappedX + wrappedY * wrappedY) / spread);
    }
  }
  return rank;
}

/** 全景での点の間隔を決める。 / Choose the site spacing at full view. */
export function choosePitch(width: number, height: number): number {
  return Math.max(MIN_PITCH, Math.sqrt((width * height) / (ROW_RATIO * MAX_SITES)));
}

let tileRanks: Uint32Array | undefined;

/** パネルの外周まで格子を作る。 / Build the lattice with a margin beyond the panel. */
export function buildLattice(width: number, height: number, pitch: number): Lattice {
  const ranks = (tileRanks ??= blueNoiseRanks(TILE));
  const rowHeight = pitch * ROW_RATIO;
  const cols = Math.ceil(width / pitch) + 4;
  const rows = Math.ceil(height / rowHeight) + 4;
  const centerCol = cols >> 1;
  const centerRow = (rows >> 1) & ~1;
  const count = cols * rows;
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const threshold = new Float32Array(count);
  const jitter = new Float32Array(count);
  const accentRoll = new Float32Array(count);
  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const i = row * cols + col;
      x[i] = (col - centerCol + (row & 1) * 0.5) * pitch;
      y[i] = (row - centerRow) * rowHeight;
      threshold[i] = ((ranks[(row % TILE) * TILE + (col % TILE)] as number) + 0.5) / (TILE * TILE);
      jitter[i] = hash2(col + 11, row + 7);
      accentRoll[i] = hash2(col + 91, row + 53);
    }
  }
  return {
    width,
    height,
    pitch,
    rowHeight,
    cols,
    rows,
    centerCol,
    centerRow,
    x,
    y,
    threshold,
    jitter,
    accentRoll,
  };
}

/** Directions 0, 1 and 2 are right, down-left and down-right. */
export function neighborIndex(site: number, cols: number, row: number, direction: number): number {
  return direction === 0 ? site + 1 : site + cols + (row & 1) - 2 + direction;
}

/** 隣接点を結ぶか乱数で決める。 / Select an edge using a repeatable roll. */
export function shouldLink(site: number, direction: number): boolean {
  return hash2(site, direction) <= 0.56;
}
