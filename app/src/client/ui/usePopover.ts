import { useLayoutEffect, useRef, useState, type RefObject } from "hono/jsx/dom";

/** Handles dismissal for header popovers. / ヘッダーのポップオーバーの開閉を扱う。 */
export function usePopover(defaultOpen = false): {
  open: boolean;
  rootRef: RefObject<HTMLDivElement | null>;
  close: () => void;
  toggle: () => void;
} {
  const [open, setOpen] = useState(defaultOpen);
  const rootRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const root = rootRef.current;
    if (!open || !root) return;
    const document = root.ownerDocument;

    const handlePointerDown = (event: PointerEvent) => {
      if (root.isConnected && !event.composedPath().includes(root)) setOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented && root.isConnected) {
        event.preventDefault();
        setOpen(false);
        root.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown, true);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  return {
    open,
    rootRef,
    close: () => setOpen(false),
    toggle: () => setOpen((previous) => !previous),
  };
}
