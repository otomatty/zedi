import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { PropsWithChildren } from "hono/jsx/dom";

export function Kbd({ children }: PropsWithChildren): JSX.Element {
  return <kbd class="z-kbd">{children}</kbd>;
}
