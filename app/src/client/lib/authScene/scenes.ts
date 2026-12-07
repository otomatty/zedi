import { hash2 } from "./lattice";
import { clamp, GROW_TIME, smooth } from "./timeline";

const SCENE_IDS = ["sunrise", "tree", "galaxy"] as const;
/** 利用できる情景。 / The available scenes. */
export type SceneId = (typeof SCENE_IDS)[number];

/** 選んだ情景と乱数の種。 / A scene selection and its seed. */
export interface SceneChoice {
  id: SceneId;
  seed: number;
}

/** 情景の注視点と濃さの計算。 / A scene focus point and sampler. */
export interface Scene {
  origin: { u: number; v: number };
  sample(u: number, v: number, time: number, out: Float32Array): void;
}

/** 直前と異なる情景を選ぶ。 / Randomly choose a scene other than the previous one. */
export function nextScene(previous?: SceneChoice, random: () => number = Math.random): SceneChoice {
  const choices = SCENE_IDS.filter((id) => id !== previous?.id);
  const id = choices[Math.floor(random() * choices.length)] as SceneId;
  const seed = (random() * 2 ** 31) | 0;
  return { id, seed: seed === previous?.seed ? (seed + 1) & 0x7fffffff : seed };
}

function mulberry(seed: number): () => number {
  return () => {
    let t = (seed += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const mix = (a: number, b: number, t: number): number => a + (b - a) * t;

function makeFbm(seed: number) {
  function noise(x: number, y: number): number {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const xf = x - xi;
    const yf = y - yi;
    const u = xf * xf * (3 - 2 * xf);
    const v = yf * yf * (3 - 2 * yf);
    return mix(
      mix(hash2(xi, yi, seed), hash2(xi + 1, yi, seed), u),
      mix(hash2(xi, yi + 1, seed), hash2(xi + 1, yi + 1, seed), u),
      v,
    );
  }
  return (x: number, y: number, octaves: number): number => {
    let sum = 0;
    let amp = 0.5;
    let norm = 0;
    for (let octave = 0; octave < octaves; octave++) {
      sum += amp * noise(x, y);
      norm += amp;
      x *= 2.03;
      y *= 2.03;
      amp *= 0.5;
    }
    return sum / norm;
  };
}

function sunrise(seed: number, aspect: number): Scene {
  const random = mulberry(seed);
  const fbm = makeFbm(seed);
  const sunX = 0.3 + random() * 0.4;
  const resolution = 400;
  const layers = Array.from({ length: 4 }, (_, i) => {
    const base = 0.5 + i * 0.105 + random() * 0.02;
    const amp = 0.2 - i * 0.03;
    const freq = 2.2 + i * 1.1 + random();
    const shift = random() * 100;
    const ridge = Float32Array.from({ length: resolution }, (_, k) => {
      const hills = fbm((k / (resolution - 1)) * freq + shift, 3.1, 5);
      return base - amp * ((1 - Math.abs(2 * hills - 1)) ** 1.6 - 0.45);
    });
    return { ridge, tone: 0.24 + i * 0.22 };
  });
  return {
    origin: { u: sunX, v: 0.44 },
    sample(u, v, time, out) {
      const sunY = 0.47 - 0.1 * smooth(0, GROW_TIME, time);
      const k = clamp(Math.round(u * (resolution - 1)), 0, resolution - 1);
      for (let i = 3; i >= 0; i--) {
        const layer = layers[i] as (typeof layers)[number];
        const height = layer.ridge[k] as number;
        if (v > height) {
          out[0] = layer.tone - 0.2 * smooth(0, 0.16, v - height) * (i < 3 ? 1 : 0.4);
          out[1] = 0;
          return;
        }
      }
      const distance = Math.hypot((u - sunX) * aspect, v - sunY);
      if (distance < 0.085) {
        out[0] = 0.92;
        out[1] = 1;
        return;
      }
      const glow = Math.exp(-(distance - 0.085) / 0.07);
      const cloud =
        smooth(0.52, 0.75, fbm(u * 3 + time * 0.03, v * 16 + 7, 3)) * (1 - smooth(0.3, 0.5, v));
      out[0] = clamp(0.05 + 0.07 * v + 0.2 * glow + 0.16 * cloud);
      out[1] = glow * 0.9;
    },
  };
}

function galaxy(seed: number, aspect: number): Scene {
  const random = mulberry(seed);
  const tilt = 0.5 + random() * 0.25;
  const angle = random() * Math.PI;
  const arms = random() < 0.5 ? 2 : 3;
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  return {
    origin: { u: 0.5, v: 0.5 },
    sample(u, v, time, out) {
      const x0 = (u - 0.5) * aspect;
      const y0 = v - 0.5;
      const x = x0 * ca + y0 * sa;
      const y = (-x0 * sa + y0 * ca) / tilt;
      const distance = Math.hypot(x, y) * 1.45;
      const theta = Math.atan2(y, x);
      const arm =
        0.5 + 0.5 * Math.cos(arms * (theta - 2.6 * Math.log(distance + 0.06) + time * 0.16));
      const core = Math.exp(-distance * 11);
      const disc = Math.exp(-distance * 2.3);
      // The sparse background dots also serve as stars.
      const tone = 0.03 + core * 0.95 + disc * (0.06 + 1.15 * arm ** 3);
      out[0] = Math.min(0.96, tone);
      out[1] = clamp(core * 1.6);
    },
  };
}

function tree(seed: number, aspect: number): Scene {
  const random = mulberry(seed);
  const fbm = makeFbm(seed);
  const segments: { x: number; y: number; dx: number; dy: number; width: number; reach: number }[] =
    [];
  const tips: { x: number; y: number }[] = [];
  // Branch x coordinates use panel height as the unit, just like y.
  function branch(
    x: number,
    y: number,
    angle: number,
    length: number,
    width: number,
    depth: number,
  ) {
    const x2 = x + Math.cos(angle) * length;
    const y2 = y + Math.sin(angle) * length;
    segments.push({ x, y, dx: x2 - x, dy: y2 - y, width, reach: width * 1.25 + 0.006 });
    if (depth === 0 || length < 0.03) {
      tips.push({ x: x2, y: y2 });
      return;
    }
    const count = depth > 3 ? 2 : random() < 0.5 ? 2 : 3;
    for (let k = 0; k < count; k++) {
      const spread = (k - (count - 1) / 2) * (0.5 + random() * 0.35) + (random() - 0.5) * 0.3;
      branch(x2, y2, angle + spread, length * (0.68 + random() * 0.12), width * 0.66, depth - 1);
    }
  }

  const rootU = 0.42 + random() * 0.16;
  branch(rootU * aspect, 0.9, -Math.PI / 2 + (random() - 0.5) * 0.15, 0.2, 0.03, 5);

  let leafMinX = Infinity;
  let leafMaxX = -Infinity;
  let leafMinY = Infinity;
  let leafMaxY = -Infinity;
  for (const tip of tips) {
    if (tip.x < leafMinX) leafMinX = tip.x;
    if (tip.x > leafMaxX) leafMaxX = tip.x;
    if (tip.y < leafMinY) leafMinY = tip.y;
    if (tip.y > leafMaxY) leafMaxY = tip.y;
  }
  leafMinX -= 0.1;
  leafMaxX += 0.1;
  leafMinY -= 0.1;
  leafMaxY += 0.1;

  function woodAt(x: number, v: number): number {
    let wood = 0;
    for (const segment of segments) {
      const { x: x1, y: y1, dx, dy, width, reach } = segment;
      const relX = x - x1;
      const relY = v - y1;
      if (
        relX < Math.min(0, dx) - reach ||
        relX > Math.max(0, dx) + reach ||
        relY < Math.min(0, dy) - reach ||
        relY > Math.max(0, dy) + reach
      )
        continue;
      const k = clamp((relX * dx + relY * dy) / (dx * dx + dy * dy));
      const distance = Math.hypot(relX - dx * k, relY - dy * k);
      wood = Math.max(wood, 1 - smooth(width * 0.55, reach, distance));
    }
    return wood;
  }

  function leavesAt(x: number, u: number, v: number): number {
    if (x < leafMinX || x > leafMaxX || v < leafMinY || v > leafMaxY) return 0;
    let leaf = 0;
    for (const tip of tips) {
      const distance = Math.hypot(x - tip.x, v - tip.y);
      if (distance < 0.1) leaf = Math.max(leaf, 1 - smooth(0.025, 0.1, distance));
    }
    if (leaf === 0) return 0;
    return leaf * (0.45 + 0.55 * fbm(u * 26, v * 26, 3));
  }

  // Reuse the still part of the tree at exact sample positions.
  const columns = new Map<number, { wood: Map<number, number>; leaf: Map<number, number> }>();
  return {
    origin: { u: rootU, v: 0.9 },
    sample(u, v, time, out) {
      if (v > 0.905) {
        out[0] = Math.max(0.2, 0.2 + 0.6 * smooth(0.905, 1, v) + 0.1 * Math.sin(u * 60));
        out[1] = 0;
        return;
      }
      const x = u * aspect;
      let column = columns.get(u);
      if (!column) {
        column = { wood: new Map(), leaf: new Map() };
        columns.set(u, column);
      }
      let wood = column.wood.get(v);
      let leaf = column.leaf.get(v);
      if (wood === undefined || leaf === undefined) {
        wood = woodAt(x, v);
        leaf = leavesAt(x, u, v);
        column.wood.set(v, wood);
        column.leaf.set(v, leaf);
      }
      const sway = 0.5 + 0.5 * Math.sin(time * 1.3 + u * 14 + v * 9);
      const leaves = leaf * (0.62 + 0.3 * sway);
      const sky = clamp(0.04 + 0.05 * (1 - v));
      out[0] = Math.max(sky, wood * 0.95, leaves);
      out[1] = wood > 0.3 ? 0 : smooth(0.62, 0.8, leaf * sway);
    },
  };
}

const scenes = { sunrise, tree, galaxy };

/** 同じ種で再現できる情景を作る。 / Create a reproducible scene from a seed. */
export function createScene(id: SceneId, seed: number, aspect: number): Scene {
  return scenes[id](seed, aspect);
}
