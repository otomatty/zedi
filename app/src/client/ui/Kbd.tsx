import type { PropsWithChildren } from "hono/jsx/dom";

/** Displays a key or shortcut using native keyboard semantics. / キーやショートカットを kbd 要素で示す。 */
export function Kbd({ children }: PropsWithChildren) {
  return <kbd class="z-kbd">{children}</kbd>;
}
