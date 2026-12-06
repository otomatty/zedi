import { useState } from "hono/jsx/dom";
import type { JSX } from "hono/jsx/dom/jsx-runtime";
import {
  buildNetwork,
  growthSchedule,
  latticePoints,
  NETWORK_DEFAULTS,
  NETWORK_MOTION,
  zoomStops,
  type NetworkOptions,
} from "../lib/knowledgeGraph";

interface AuthNetworkProps {
  options?: Partial<NetworkOptions>;
  initialSeed?: number;
  nextSeed?: () => number;
}

const HOLD_SECONDS = 6;

// Preserve the SVG attribute's case across DOM implementations.
function normalizeLineLength(line: SVGLineElement | null) {
  line?.setAttribute("pathLength", "1");
}

function randomSeed() {
  return Math.floor(Math.random() * 2 ** 32);
}

/** Decorative triangular lattice. CSS animates each seeded network in birth order. */
export function AuthNetwork({
  options,
  initialSeed,
  nextSeed = randomSeed,
}: AuthNetworkProps): JSX.Element {
  const [seed, setSeed] = useState(() => initialSeed ?? options?.seed ?? randomSeed());
  const settings = { ...NETWORK_DEFAULTS, ...options, seed };
  const { width, height } = settings;
  const network = buildNetwork(settings);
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
    const next = nextSeed();
    setSeed(next === seed ? (seed + 1) >>> 0 : next);
  }

  return (
    <div
      class="auth-network"
      aria-hidden="true"
      style={{ "--network-aspect": String(width / height) }}
    >
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice">
        <g class="auth-network-zoom" key={seed} style={zoomStyle}>
          <g class="auth-network-dots">
            {latticePoints(settings).map(({ site, x, y }) => (
              <circle key={site.join()} cx={x} cy={y} r={1.5} />
            ))}
          </g>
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
                  r={2.2 + degree * 0.55}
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
