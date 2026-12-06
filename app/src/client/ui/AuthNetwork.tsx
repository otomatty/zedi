import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useRef, useState } from "hono/jsx/dom";

/** The drawing module, loaded on demand. / 描画モジュール（必要なときに読み込む）。 */
export interface NetworkSceneModule {
  mountNetworkScene: (
    canvas: HTMLCanvasElement,
    options: { reducedMotion: boolean; seed?: number },
  ) => () => void;
}

type NetworkState = "idle" | "loading" | "running" | "fallback";

/** Below this width the introduction is hidden, so three.js is not downloaded. / これ未満では読み込まない。 */
const WIDE_QUERY = "(width >= 900px)";
const REDUCED_MOTION_QUERY = "(prefers-reduced-motion: reduce)";

/** Static picture shown when WebGL or the chunk is unavailable. / WebGL が使えないときの代わりの絵。 */
export function AuthIllustration(): JSX.Element {
  return (
    <svg class="auth-illustration" viewBox="0 0 480 234" aria-hidden="true">
      <g fill="none" stroke="var(--missing-line)" stroke-width="1.4">
        <path d="M167 70 C220 70 193 115 242 115" />
        <path d="M298 140 C298 181 230 177 190 183" />
        <path d="M359 106 C396 106 367 62 395 62" />
      </g>
      <g fill="var(--sheet)" stroke="var(--rule)">
        <rect x="16" y="24" width="152" height="88" rx="11" />
        <rect
          x="240"
          y="81"
          width="120"
          height="70"
          rx="11"
          fill="var(--accent-soft)"
          stroke="var(--accent-line)"
        />
        <rect
          x="390"
          y="31"
          width="84"
          height="57"
          rx="10"
          fill="var(--paper)"
          stroke="var(--missing-line)"
          stroke-dasharray="4 3"
        />
      </g>
      <rect x="58" y="151" width="137" height="73" rx="11" fill="var(--ink)" />
      <g fill="none" stroke-linecap="round" stroke-width="4">
        <path d="M32 45h50 M256 101h38" stroke="var(--accent)" />
        <path
          d="M32 64h112 M32 78h93 M32 92h70 M256 119h84 M256 132h60 M406 59h43"
          stroke="var(--missing-line)"
        />
        <path d="M74 172h47 M74 192h100 M74 205h74" stroke="var(--on-ink)" opacity=".75" />
      </g>
    </svg>
  );
}

const loadNetworkScene = (): Promise<NetworkSceneModule> => import("./authNetworkScene");

/**
 * A decorative three.js network of connecting nodes. It loads only on wide screens and shows
 * the static picture if loading or WebGL fails. Errors are swallowed on purpose.
 * つながっていく知識のネットワーク（装飾）。幅があるときだけ読み込み、失敗したら静的な絵にする。
 */
export function AuthNetwork({
  loadScene = loadNetworkScene,
}: {
  loadScene?: () => Promise<NetworkSceneModule>;
}): JSX.Element {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [state, setState] = useState<NetworkState>("idle");

  useEffect(() => {
    const wide = window.matchMedia(WIDE_QUERY);
    let dispose: (() => void) | null = null;
    // Bumped on every start and stop, so a load that finishes late can tell it is stale.
    let generation = 0;

    const stop = () => {
      generation++;
      dispose?.();
      dispose = null;
      setState("idle");
    };
    const start = () => {
      const mine = ++generation;
      setState("loading");
      loadScene()
        .then(({ mountNetworkScene }) => {
          if (mine !== generation) return;
          if (!canvas.current) throw new Error("canvas is not mounted");
          dispose = mountNetworkScene(canvas.current, {
            reducedMotion: window.matchMedia(REDUCED_MOTION_QUERY).matches,
          });
          setState("running");
        })
        .catch(() => {
          if (mine === generation) setState("fallback");
        });
    };
    const onChange = () => {
      if (wide.matches) start();
      else stop();
    };

    if (wide.matches) start();
    wide.addEventListener("change", onChange);
    return () => {
      wide.removeEventListener("change", onChange);
      generation++;
      dispose?.();
      dispose = null;
    };
  }, [loadScene]);

  return (
    <div class="auth-network" aria-hidden="true" data-state={state}>
      <canvas ref={canvas} />
      {state === "fallback" ? <AuthIllustration /> : null}
    </div>
  );
}
