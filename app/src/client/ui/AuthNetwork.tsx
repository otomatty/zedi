import { useId, useState } from "hono/jsx/dom";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import {
  buildNetwork,
  growthSchedule,
  NETWORK_DEFAULTS,
  NETWORK_MOTION,
  zoomStops,
  type LatticeOptions,
  type NetworkFrame,
} from "../lib/knowledgeGraph";

import {
  ILLUSTRATIONS,
  illustrationSites,
  nextScene as chooseScene,
  type NetworkScene,
} from "../lib/networkIllustrations";

interface AuthNetworkProps {
  options?: Partial<LatticeOptions & { frame: NetworkFrame }>;
  initialScene?: NetworkScene;
  nextScene?: (previous: NetworkScene) => NetworkScene;
}

const HOLD_SECONDS = 1.5;

// Preserve the SVG attribute's case across DOM implementations.
function normalizeLineLength(line: SVGLineElement | null) {
  line?.setAttribute("pathLength", "1");
}

/** Decorative triangular lattice. CSS animates each illustration in birth order. */
export function AuthNetwork({
  options,
  initialScene,
  nextScene = (previous) => chooseScene(previous, Math.random),
}: AuthNetworkProps): JSX.Element {
  const [scene, setScene] = useState(() => initialScene ?? chooseScene(undefined, Math.random));
  const patternId = useId();
  const settings = { ...NETWORK_DEFAULTS, ...options };
  const { width, height, spacing } = settings;
  const tileHeight = spacing * Math.sqrt(3);
  const illustration =
    ILLUSTRATIONS.find(({ id }) => id === scene.illustrationId) ?? ILLUSTRATIONS[0];
  const sites = illustrationSites(illustration, { ...settings, mirror: scene.mirror });
  const network = buildNetwork(sites, { ...settings, seed: scene.seed });
  const { nodes, edges } = network;
  const times = growthSchedule(nodes.length);
  const zoom = zoomStops(network, times, settings);
  const delay = (order: number) => ({ "--d": `${times[order]}s` });
  const zoomStyle = {
    "--growth-duration": `${NETWORK_MOTION.duration}s`,
    "--fade-delay": `${NETWORK_MOTION.duration + HOLD_SECONDS}s`,
    ...Object.fromEntries(zoom.map(({ scale }, index) => [`--z${index}`, String(scale)])),
  };

  function restart(event: AnimationEvent) {
    if (event.target !== event.currentTarget || event.animationName !== "auth-network-fade") return;
    setScene(nextScene(scene));
  }

  return (
    <div class="auth-network" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid meet">
        <defs>
          <pattern id={patternId} patternUnits="userSpaceOnUse" width={spacing} height={tileHeight}>
            <circle cx={0} cy={0} r={1.3} />
            <circle cx={spacing} cy={0} r={1.3} />
            <circle cx={0} cy={tileHeight} r={1.3} />
            <circle cx={spacing} cy={tileHeight} r={1.3} />
            <circle cx={spacing / 2} cy={tileHeight / 2} r={1.3} />
          </pattern>
        </defs>
        <g
          class="auth-network-zoom"
          key={`${scene.illustrationId}:${scene.seed}:${scene.mirror}`}
          style={zoomStyle}
        >
          <rect
            class="auth-network-dots"
            x={-3 * width}
            y={-3 * height}
            width={7 * width}
            height={7 * height}
            fill={`url(#${patternId})`}
          />
          <g class="auth-network-graph" onAnimationEnd={restart}>
            <g class="auth-network-edges">
              {edges.map(({ id, from, to, order }) => {
                const start = nodes[from];
                const end = nodes[to];
                if (!start || !end) return null;
                return (
                  <line
                    key={id}
                    class="auth-network-edge"
                    x1={start.x}
                    y1={start.y}
                    x2={end.x}
                    y2={end.y}
                    ref={normalizeLineLength}
                    style={delay(order)}
                  />
                );
              })}
            </g>
            <g class="auth-network-nodes">
              {nodes.map(({ id, x, y, degree, hub, order }) => (
                <circle
                  key={id}
                  class="auth-network-node"
                  cx={x}
                  cy={y}
                  r={2.4 + degree * 0.35}
                  data-hub={hub ? "true" : undefined}
                  style={delay(order)}
                />
              ))}
            </g>
          </g>
        </g>
      </svg>
    </div>
  );
}
