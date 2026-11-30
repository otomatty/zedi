import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { useEffect, useId, useRef, type Child, type PropsWithChildren } from "hono/jsx/dom";
import { IconButton } from "./IconButton";

type DialogProps = PropsWithChildren<{
  open: boolean;
  title: string;
  description?: string;
  onClose: () => void;
  footer?: Child;
}>;

/** Opens a labelled native modal controlled by its caller. / 呼び出し側が開閉を制御する、名前付きのネイティブモーダル。 */
export function Dialog({
  open,
  title,
  description,
  onClose,
  children,
  footer,
}: DialogProps): JSX.Element {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const id = useId();

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!open || !dialog) return;
    const opener = dialog.ownerDocument.activeElement;
    if (!dialog.open) dialog.showModal();
    return () => {
      if (dialog.open) dialog.close();
      if (opener?.isConnected && "focus" in opener && typeof opener.focus === "function") {
        opener.focus();
      }
    };
  }, [open]);

  function requestClose(event: Event) {
    event.preventDefault();
    onClose();
  }

  return (
    <dialog
      ref={dialogRef}
      class="z-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={description ? `${id}-description` : undefined}
      onCancel={requestClose}
      onKeyDown={(event: KeyboardEvent) => {
        if (event.key === "Escape" && !event.defaultPrevented) requestClose(event);
      }}
      onClick={(event: MouseEvent) => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div class="z-dialog-panel">
        <div class="z-dialog-heading">
          <div>
            <h2 id={`${id}-title`} class="z-dialog-title">
              {title}
            </h2>
            {description && (
              <p id={`${id}-description`} class="z-dialog-description">
                {description}
              </p>
            )}
          </div>
          <IconButton icon="close" label="閉じる" onClick={onClose} />
        </div>
        <div class="z-dialog-body">{children}</div>
        {footer != null && <footer class="z-dialog-footer">{footer}</footer>}
      </div>
    </dialog>
  );
}
