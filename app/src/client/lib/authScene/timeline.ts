import type { Lattice } from "./lattice";

export const GROW_TIME = 7;
const FADE_TIME = 10;
export const CYCLE_TIME = 12;

export function clamp(value: number, min = 0, max = 1): number {
  return Math.min(max, Math.max(min, value));
}

function smoothstep(t: number): number {
  return t * t * (3 - 2 * t);
}

export function smooth(min: number, max: number, value: number): number {
  return smoothstep(clamp((value - min) / (max - min)));
}

export function cycleFrame(time: number): { p: number; e: number; fade: number } {
  const p = clamp(time / GROW_TIME);
  return { p, e: smoothstep(p), fade: 1 - smooth(FADE_TIME, CYCLE_TIME, time) };
}

export interface Camera {
  zoom: number;
  focusX: number;
  focusY: number;
}

export function cameraFor(pitch: number, originX: number, originY: number, eased: number): Camera {
  if (eased === 1) return { zoom: 1, focusX: 0, focusY: 0 };
  const startZoom = 110 / pitch;
  const zoom = startZoom ** (1 - eased);
  const pan = startZoom === 1 ? eased : (1 / zoom - 1 / startZoom) / (1 - 1 / startZoom);
  return { zoom, focusX: originX * (1 - pan), focusY: originY * (1 - pan) };
}

export function growthFront(maxDistance: number, progress: number): number {
  return 70 + (maxDistance + 90 - 70) * progress ** 1.6;
}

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

/** 残りの変化量のうち、このコマで進める割合。 */
export function levelEase(dt: number): number {
  return 1 - Math.exp(-dt * 10);
}

export function radiusScale(pitch: number, zoom: number): number {
  return 0.39 * pitch * zoom ** 0.62;
}

export function nodeRadius(scale: number, threshold: number, level: number): number {
  return scale * (1.16 - 0.3 * threshold) * Math.sqrt(level);
}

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
