import { neighborIndex, shouldLink, type Lattice } from "./lattice";
import type { Scene } from "./scenes";
import {
  cameraFor,
  clamp,
  cycleFrame,
  growthFront,
  levelEase,
  nodeRadius,
  radiusScale,
  targetLevel,
  visibleRange,
  type Camera,
} from "./timeline";

const SAMPLE_STRIDE = 4;
const TAU = Math.PI * 2;

/** 描画に必要なキャンバス操作。 / The canvas operations used to paint a frame. */
export type PaintContext = Pick<
  CanvasRenderingContext2D,
  | "setTransform"
  | "globalAlpha"
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "fillRect"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "arc"
  | "fill"
  | "stroke"
>;

/** 認証画面で使う描画色。 / The colors of the authentication scene. */
export interface SceneColors {
  paper: string;
  ink: string;
  accent: string;
  link: string;
  dot: string;
}

interface Painter {
  lattice: Lattice;
  scene: Scene;
  originX: number;
  originY: number;
  maxDistance: number;
  distance: Float32Array;
  tone: Float32Array;
  accent: Float32Array;
  level: Float32Array;
  sample: Float32Array;
  frameNumber: number;
}

interface PaintFrame extends Camera, ReturnType<typeof visibleRange> {
  fade: number;
}

/** 情景ごとの描画状態を初期化する。 / Initialize the drawing state for a scene. */
export function createPainter(lattice: Lattice, scene: Scene): Painter {
  const { width, height, x, y } = lattice;
  const originX = (scene.origin.u - 0.5) * width;
  const originY = (scene.origin.v - 0.5) * height;
  const maxDistance = Math.hypot(width / 2 + Math.abs(originX), height / 2 + Math.abs(originY));
  return {
    lattice,
    scene,
    originX,
    originY,
    maxDistance,
    distance: Float32Array.from(x, (value, i) =>
      Math.hypot(value - originX, (y[i] as number) - originY),
    ),
    tone: new Float32Array(x.length),
    accent: new Float32Array(x.length),
    level: new Float32Array(x.length),
    sample: new Float32Array(2),
    frameNumber: 0,
  };
}

/** 見える点の濃さを読み、点灯状態を進める。 / Sample visible sites and advance their levels. */
export function step(state: Painter, time: number, dt: number, snap = false): PaintFrame {
  const { lattice, scene, originX, originY, maxDistance, tone, accent, distance, level, sample } =
    state;
  const { pitch, width, height, cols, x, y, threshold, jitter } = lattice;
  const { p, e, fade } = cycleFrame(time);
  const camera = cameraFor(pitch, originX, originY, e);
  const range = visibleRange(lattice, camera);
  const { c0, c1, r0, r1 } = range;
  const front = growthFront(maxDistance, p);
  const ease = snap ? 1 : levelEase(dt);

  state.frameNumber++;
  for (let row = r0; row <= r1; row++) {
    if (!snap && row % SAMPLE_STRIDE !== state.frameNumber % SAMPLE_STRIDE) continue;
    for (let col = c0; col <= c1; col++) {
      const i = row * cols + col;
      scene.sample((x[i] as number) / width + 0.5, (y[i] as number) / height + 0.5, time, sample);
      tone[i] = sample[0] as number;
      accent[i] = sample[1] as number;
    }
  }

  for (let row = r0; row <= r1; row++) {
    for (let col = c0; col <= c1; col++) {
      const i = row * cols + col;
      const target = targetLevel(
        tone[i] as number,
        threshold[i] as number,
        front,
        distance[i] as number,
        camera.zoom,
        jitter[i] as number,
      );
      const current = level[i] as number;
      level[i] = current + (target - current) * ease;
    }
  }
  return { ...camera, ...range, fade };
}

/** 紙から前景へ順に描く。 / Paint from the paper through to the foreground. */
export function paint(
  ctx: PaintContext,
  state: Painter,
  frame: PaintFrame,
  colors: SceneColors,
  dpr: number,
): void {
  const { lattice, level, accent } = state;
  const { width, height, cols, x, y, pitch, threshold, accentRoll } = lattice;
  const { zoom, focusX, focusY, fade, c0, c1, r0, r1 } = frame;
  const scale = radiusScale(pitch, zoom);
  const screenX = (i: number) => width / 2 + ((x[i] as number) - focusX) * zoom;
  const screenY = (i: number) => height / 2 + ((y[i] as number) - focusY) * zoom;

  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.globalAlpha = 1;
  ctx.fillStyle = colors.paper;
  ctx.fillRect(0, 0, width, height);

  const guides = clamp((zoom - 2.2) / 4) * fade;
  if (guides > 0.01) {
    const radius = Math.max(0.9, scale * 0.14);
    ctx.globalAlpha = guides;
    ctx.fillStyle = colors.dot;
    ctx.beginPath();
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const i = row * cols + col;
        const sx = screenX(i);
        const sy = screenY(i);
        ctx.moveTo(sx + radius, sy);
        ctx.arc(sx, sy, radius, 0, TAU);
      }
    }
    ctx.fill();
  }

  ctx.globalAlpha = fade * (zoom > 3 ? 1 : 0.55 + 0.15 * (zoom - 1));
  ctx.strokeStyle = colors.link;
  ctx.lineWidth = Math.max(0.6, scale * 0.2);
  ctx.beginPath();
  for (let row = r0; row < r1; row++) {
    for (let col = Math.max(1, c0); col < c1; col++) {
      const i = row * cols + col;
      if ((level[i] as number) < 0.5) continue;
      for (let direction = 0; direction < 3; direction++) {
        const neighbor = neighborIndex(i, cols, row, direction);
        if ((level[neighbor] as number) < 0.5 || !shouldLink(i, direction)) continue;
        ctx.moveTo(screenX(i), screenY(i));
        ctx.lineTo(screenX(neighbor), screenY(neighbor));
      }
    }
  }
  ctx.stroke();

  ctx.globalAlpha = fade;
  for (let pass = 0; pass < 2; pass++) {
    ctx.fillStyle = pass ? colors.accent : colors.ink;
    ctx.beginPath();
    for (let row = r0; row <= r1; row++) {
      for (let col = c0; col <= c1; col++) {
        const i = row * cols + col;
        const current = level[i] as number;
        if (
          current < 0.04 ||
          (accent[i] as number) * 0.45 > (accentRoll[i] as number) !== (pass === 1)
        )
          continue;
        const radius = nodeRadius(scale, threshold[i] as number, current);
        const sx = screenX(i);
        const sy = screenY(i);
        ctx.moveTo(sx + radius, sy);
        ctx.arc(sx, sy, radius, 0, TAU);
      }
    }
    ctx.fill();
  }
  ctx.globalAlpha = 1;
}
