import { useLayoutEffect, useRef } from "hono/jsx/dom";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { buildLattice, choosePitch } from "../lib/authScene/lattice";
import { createPainter, paint, step, type SceneColors } from "../lib/authScene/painter";
import { chooseScene, createScene, type SceneChoice } from "../lib/authScene/scenes";

const STILL_TIME = 9.5;
const MAX_FRAME_MS = 100;

// 画面遷移で付け直されても同じシーンを流すため、ページ読み込みごとに 1 回だけ選ぶ。
let pageScene: SceneChoice | undefined;
function pageChoice(): SceneChoice {
  pageScene ??= chooseScene();
  return pageScene;
}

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
  choice: SceneChoice,
) {
  const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
  const theme = window.matchMedia("(prefers-color-scheme: dark)");
  // 未接続のあいだは空の配色になるので、大きさが取れて painter を作るときに読む。
  let colors: SceneColors | undefined;
  let built = false;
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
    if (painter && colors) paint(ctx, painter, step(painter, STILL_TIME, 0, true), colors, dpr);
  }

  function tick(now: number) {
    request = undefined;
    if (!painter || !colors || motion.matches) return;
    const elapsed = last === undefined ? 0 : Math.min(MAX_FRAME_MS, now - last);
    last = now;
    timeMs += elapsed;
    paint(ctx, painter, step(painter, timeMs / 1000, elapsed / 1000), colors, dpr);
    request = requestAnimationFrame(tick);
  }

  function start() {
    if (painter && request === undefined) request = requestAnimationFrame(tick);
  }

  function rebuild(width: number, height: number, pixelRatio: number, reveal: boolean) {
    dpr = pixelRatio;
    colors ??= readColors(canvas);
    canvas.width = Math.ceil(width * dpr);
    canvas.height = Math.ceil(height * dpr);
    const lattice = buildLattice(width, height, choosePitch(width, height));
    painter = createPainter(lattice, createScene(choice.id, choice.seed, width / height));
    built = true;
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
      rebuild(width, height, pixelRatio, built);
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
    if (colors) colors = readColors(canvas);
    if (motion.matches) drawStill();
  }

  function updateMotion() {
    if (motion.matches) {
      stop();
      drawStill();
    } else {
      timeMs = 0;
      if (painter) {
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

export function AuthNetwork({ scene }: { scene?: SceneChoice }): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const element = canvas.current;
    const parent = element?.parentElement;
    const ctx = element?.getContext("2d");
    if (element && parent && ctx) return runScene(element, parent, ctx, scene ?? pageChoice());
  }, [scene]);
  return (
    <div class="auth-network" aria-hidden="true">
      <canvas ref={canvas} />
    </div>
  );
}
