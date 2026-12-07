import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { PropsWithChildren } from "hono/jsx/dom";

export function CardGrid({ label, children }: PropsWithChildren<{ label?: string }>): JSX.Element {
  return (
    <ul class="z-card-grid" role="list" aria-label={label}>
      {children}
    </ul>
  );
}

export function CardGridItem({ children }: PropsWithChildren): JSX.Element {
  return <li class="z-card-grid-item">{children}</li>;
}
