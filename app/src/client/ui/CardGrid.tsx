import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { PropsWithChildren } from "hono/jsx/dom";

/** Arranges page cards in the shared responsive grid. / 共通のレスポンシブグリッドにページカードを並べる。 */
export function CardGrid({ label, children }: PropsWithChildren<{ label?: string }>): JSX.Element {
  return (
    <ul class="z-card-grid" role="list" aria-label={label}>
      {children}
    </ul>
  );
}

/** Wraps a card as a grid list item. / カードをグリッド内のリスト項目として包む。 */
export function CardGridItem({ children }: PropsWithChildren): JSX.Element {
  return <li class="z-card-grid-item">{children}</li>;
}
