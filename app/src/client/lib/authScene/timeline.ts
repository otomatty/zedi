import type { Lattice } from "./lattice";

/** 全景に達する秒数。 / Seconds until the full view. */
export const GROW_TIME = 7;
const FADE_TIME = 10;
/** 情景の切り替わりまでの秒数。 / Seconds before the next scene starts. */
export const CYCLE_TIME = 12;

/** 値を範囲内に収める。 / Clamp a value to a range. */
export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

/** 範囲内を滑らかに補間する。 / Ease a value across a range. */
export function smooth(min: number, max: number, value: number): number {
  return smoothstep(clamp((value - min) / (max - min)));
}

/** 時刻から成長と消え具合を求める。 / Compute growth and fade from elapsed time. */
export function cycleFrame(time: number): { p: number; e: number; fade: number } {
  const p = clamp(time / GROW_TIME);
  return { p, e: smoothstep(p), fade: 1 - smooth(FADE_TIME, CYCLE_TIME, time) };
}

/** ズームとパネル上の注視点。 / The zoom and focal point on the panel. */
export interface Camera {
  zoom: number;
  focusX: number;
  focusY: number;
}

/** 情景からパネル中央へ注視点を移す。 / Move the focus from the scene origin to the panel center. */
export function cameraFor(pitch: number, originX: number, originY: number, eased: number): Camera {
  if (eased === 1) return { zoom: 1, focusX: 0, focusY: 0 };
  const startZoom = 110 / pitch;
  const zoom = startZoom ** (1 - eased);
  const pan = startZoom === 1 ? eased : (1 / zoom - 1 / startZoom) / (1 - 1 / startZoom);
  return { zoom, focusX: originX * (1 - pan), focusY: originY * (1 - pan) };
}

/** 成長の前線までの距離を求める。 / Find the distance to the growth front. */
export function growthFront(maxDistance: number, progress: number): number {
  return 70 + (maxDistance + 90 - 70) * progress ** 1.6;
}

/** 濃さと前線から点灯の目標を求める。 / Compute a site’s target level from density and growth. */
export function targetLevel(
  tone: number,
  threshold: number,
  front: number,
  distance: number,
  zoom: number,
  jitter: number,
): number {
  const density = smoothstep(clamp((Math.min(0.97, tone) - threshold) / 0.07));
  return density * clamp((front - distance * zoom - jitter * 60) / 30);
}

/** 前コマから点灯状態を進める割合。 / The fraction of the remaining change to apply this frame. */
export function levelEase(dt: number): number {
  return 1 - Math.exp(-dt * 10);
}

/** コマ全体で共通の半径スケール。 / Compute the radius scale shared by the frame. */
export function radiusScale(pitch: number, zoom: number): number {
  return 0.39 * pitch * zoom ** 0.62;
}

/** 点のしきい値と点灯状態から半径を求める。 / Size a dot from its threshold and level. */
export function nodeRadius(scale: number, threshold: number, level: number): number {
  return scale * (1.16 - 0.3 * threshold) * Math.sqrt(level);
}

/** 画面に映る格子の範囲を求める。 / Bound the lattice sites visible to the camera. */
export function visibleRange(
  lattice: Lattice,
  camera: Camera,
): { c0: number; c1: number; r0: number; r1: number } {
  const { width, height, pitch, rowHeight, cols, rows, centerCol, centerRow } = lattice;
  const { zoom, focusX, focusY } = camera;
  const halfWidth = width / 2 / zoom + pitch * 2;
  const halfHeight = height / 2 / zoom + rowHeight * 2;
  return {
    c0: Math.max(0, centerCol + Math.floor((focusX - halfWidth) / pitch) - 1),
    c1: Math.min(cols - 1, centerCol + Math.ceil((focusX + halfWidth) / pitch) + 1),
    r0: Math.max(0, centerRow + Math.floor((focusY - halfHeight) / rowHeight)),
    r1: Math.min(rows - 1, centerRow + Math.ceil((focusY + halfHeight) / rowHeight)),
  };
}
