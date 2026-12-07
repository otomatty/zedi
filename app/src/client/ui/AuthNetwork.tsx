import { useLayoutEffect, useRef } from "hono/jsx/dom";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { buildLattice, choosePitch } from "../lib/authScene/lattice";
import { createPainter, paint, step, type SceneColors } from "../lib/authScene/painter";
import { createScene, nextScene, type SceneChoice } from "../lib/authScene/scenes";
import { CYCLE_TIME } from "../lib/authScene/timeline";

const STILL_TIME = 9.5;
const MAX_FRAME_MS = 100;

function readColors(canvas: HTMLCanvasElement): SceneColors {
  const style = getComputedStyle(canvas);
  return {
    paper: style.getPropertyValue("--paper").trim(),
    ink: style.getPropertyValue("--ink").trim(),
    accent: style.getPropertyValue("--accent").trim(),
    link: style.getPropertyValue("--missing-line").trim(),
    dot: style.getPropertyValue("--rule-strong").trim(),
  };
}

/**
 * 画面の倍率が変わるたびに `onChange` を呼ぶ。戻り値で登録を外す。
 * Calls `onChange` each time devicePixelRatio changes; the returned function stops watching.
 */
function watchPixelRatio(onChange: () => void): () => void {
  let query: MediaQueryList | undefined;
  const handle = () => {
    onChange();
    listen();
  };
  function unlisten() {
    query?.removeEventListener("change", handle);
    query = undefined;
  }
  function listen() {
    unlisten();
    query = window.matchMedia(`(resolution: ${window.devicePixelRatio || 1}dppx)`);
    query.addEventListener("change", handle);
  }
  listen();
  return unlisten;
}

function runScene(
  canvas: HTMLCanvasElement,
  parent: HTMLElement,
  ctx: CanvasRenderingContext2D,
  random: () => number,
) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const theme = window.matchMedia("(prefers-color-scheme: dark)");
  let colors: SceneColors;
  let choice: SceneChoice | undefined;
  let painter: ReturnType<typeof createPainter> | undefined;
  let timeMs = 0;
  let last: number | undefined;
  let request: number | undefined;
  let resizeTimer: ReturnType<typeof setTimeout> | undefined;
  let alive = true;
  let dpr = 1;

  function stop() {
    if (request !== undefined) cancelAnimationFrame(request);
    request = undefined;
    last = undefined;
  }

  function clearResizeTimer() {
    if (resizeTimer !== undefined) clearTimeout(resizeTimer);
    resizeTimer = undefined;
  }

  function drawStill() {
    if (painter) paint(ctx, painter, step(painter, STILL_TIME, 0, true), colors, dpr);
  }

  function tick(now: number) {
    request = undefined;
    if (!painter || motion.matches) return;
    const elapsed = last === undefined ? 0 : Math.min(MAX_FRAME_MS, now - last);
    last = now;
    timeMs += elapsed;
    if (timeMs >= CYCLE_TIME * 1000) {
      const lattice = painter.lattice;
      choice = nextScene(choice, random);
      painter = createPainter(
        lattice,
        createScene(choice.id, choice.seed, lattice.width / lattice.height),
      );
      colors = readColors(canvas);
      timeMs = 0;
    }
    paint(ctx, painter, step(painter, timeMs / 1000, elapsed / 1000), colors, dpr);
    request = requestAnimationFrame(tick);
  }

  function start() {
    if (painter && request === undefined) request = requestAnimationFrame(tick);
  }

  function rebuild(width: number, height: number, pixelRatio: number, reveal: boolean) {
    dpr = pixelRatio;
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    if (!choice) {
      choice = nextScene(undefined, random);
      colors = readColors(canvas);
    }
    const lattice = buildLattice(width, height, choosePitch(width, height));
    painter = createPainter(lattice, createScene(choice.id, choice.seed, width / height));
    if (motion.matches) drawStill();
    else if (reveal) paint(ctx, painter, step(painter, timeMs / 1000, 0, true), colors, dpr);
    if (!motion.matches) start();
  }

  function resize() {
    if (!alive) return;
    const rect = parent.getBoundingClientRect();
    const width = Math.round(rect.width);
    const height = Math.round(rect.height);
    if (width === 0 || height === 0) {
      clearResizeTimer();
      stop();
      painter = undefined;
      return;
    }

    const pixelRatio = Math.min(2, window.devicePixelRatio || 1);
    if (
      painter?.lattice.width === width &&
      painter.lattice.height === height &&
      dpr === pixelRatio
    ) {
      clearResizeTimer();
      return;
    }
    if (!painter) {
      rebuild(width, height, pixelRatio, choice !== undefined);
      return;
    }
    clearResizeTimer();
    resizeTimer = setTimeout(() => {
      resizeTimer = undefined;
      if (!alive) return;
      rebuild(width, height, pixelRatio, true);
    }, 150);
  }

  function updateTheme() {
    colors = readColors(canvas);
    if (motion.matches) drawStill();
  }

  function updateMotion() {
    if (motion.matches) {
      stop();
      drawStill();
    } else {
      timeMs = 0;
      if (painter && choice) {
        const { lattice } = painter;
        painter = createPainter(
          lattice,
          createScene(choice.id, choice.seed, lattice.width / lattice.height),
        );
      }
      start();
    }
  }

  const observer = new ResizeObserver(resize);
  observer.observe(parent);
  theme.addEventListener("change", updateTheme);
  motion.addEventListener("change", updateMotion);
  const stopWatchingDensity = watchPixelRatio(resize);
  resize();

  return () => {
    alive = false;
    stopWatchingDensity();
    clearResizeTimer();
    stop();
    observer.disconnect();
    theme.removeEventListener("change", updateTheme);
    motion.removeEventListener("change", updateMotion);
  };
}

/** 認証画面の装飾用の情景。 / Decorative scenes for the shared authentication layout. */
export function AuthNetwork({ random = Math.random }: { random?: () => number }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const element = canvas.current;
    const parent = element?.parentElement;
    const ctx = element?.getContext("2d");
    if (element && parent && ctx) return runScene(element, parent, ctx, random);
  }, [random]);
  return (
    <div class="auth-network" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
