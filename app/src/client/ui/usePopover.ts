import { useLayoutEffect, useRef, useState, type RefObject } from "hono/jsx/dom";

const openPopovers = new WeakMap<Document, () => void>();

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
    const dismiss = () => setOpen(false);
    openPopovers.get(document)?.();
    openPopovers.set(document, dismiss);

    const handlePointerDown = (event: PointerEvent) => {
      if (root.isConnected && !event.composedPath().includes(root)) dismiss();
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        root.isConnected &&
        openPopovers.get(document) === dismiss
      ) {
        event.preventDefault();
        dismiss();
        root.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", handlePointerDown, true);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      if (openPopovers.get(document) === dismiss) openPopovers.delete(document);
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
