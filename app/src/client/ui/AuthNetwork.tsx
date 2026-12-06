import type { JSX } from "hono/jsx/dom/jsx-runtime";
import {
  buildNetwork,
  latticePoints,
  NETWORK_DEFAULTS,
  type NetworkOptions,
} from "../lib/knowledgeGraph";

const STEP_MS = 280;

// Preserve the SVG attribute's case across DOM implementations.
function normalizeLineLength(line: SVGLineElement | null) {
  line?.setAttribute("pathLength", "1");
}

/** Decorative triangular lattice. CSS animates the edges and nodes in birth order. */
export function AuthNetwork({ options }: { options?: Partial<NetworkOptions> }): JSX.Element {
  const { width, height, spacing } = { ...NETWORK_DEFAULTS, ...options };
  const { nodes, edges } = buildNetwork(options);
  const delay = (order: number) => ({ "--d": `${(order * STEP_MS) / 1000}s` });

  return (
    <div class="auth-network" aria-hidden="true">
      <svg viewBox={`0 0 ${width} ${height}`} preserveAspectRatio="xMidYMid slice">
        <g class="auth-network-dots">
          {latticePoints({ width, height, spacing }).map(({ site, x, y }) => (
            <circle key={site.join()} cx={x} cy={y} r={1.5} />
          ))}
        </g>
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
              r={3.2 + degree * 0.9}
              data-hub={hub ? "true" : undefined}
              style={delay(order)}
            />
          ))}
        </g>
      </svg>
    </div>
  );
}
