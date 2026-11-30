import { useLayoutEffect, useRef, useState } from "hono/jsx/dom";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";

export interface AppMenuItem {
  href: string;
  label: string;
  icon: IconName;
  tone?: "accent" | "ok";
  current?: boolean;
}

export interface AppMenuNote {
  href: string;
  label: string;
  initial: string;
  color: string;
  current?: boolean;
  sharedBy?: string;
}

export interface AppMenuProps {
  items: AppMenuItem[];
  notes?: AppMenuNote[];
  newNoteHref?: string;
  allNotesHref?: string;
  defaultOpen?: boolean;
}

/** Opens a launcher for app destinations and notes. / アプリ内の移動先とノートを選ぶメニューを開く。 */
export function AppMenu({
  items,
  notes = [],
  newNoteHref,
  allNotesHref,
  defaultOpen = false,
}: AppMenuProps) {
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

  const close = () => setOpen(false);
  return (
    <div class="z-app-menu" ref={rootRef}>
      <IconButton
        variant="round"
        icon="apps"
        label="移動先のメニュー"
        haspopup="dialog"
        expanded={open}
        onClick={() => setOpen((previous) => !previous)}
      />
      {open && (
        <div class="z-app-menu-panel" role="dialog" aria-label="移動先">
          <div class="z-app-menu-grid">
            {items.map(({ href, label, icon, tone, current }) => (
              <a
                key={href}
                class="z-app-menu-tile"
                href={href}
                aria-current={current ? "page" : undefined}
                onClick={close}
              >
                <span class="z-app-menu-icon" data-tone={tone}>
                  <Icon name={icon} size={23} />
                </span>
                <span>{label}</span>
              </a>
            ))}
          </div>
          {(notes.length > 0 || newNoteHref || allNotesHref) && (
            <section class="z-app-menu-notes">
              <h2 class="z-app-menu-section-title">ノート</h2>
              {(notes.length > 0 || newNoteHref) && (
                <div class="z-app-menu-grid">
                  {notes.map(({ href, label, initial, color, current, sharedBy }) => (
                    <a
                      key={href}
                      class="z-app-menu-tile"
                      href={href}
                      aria-current={current ? "page" : undefined}
                      onClick={close}
                    >
                      <span class="z-app-menu-note-icon" style={{ backgroundColor: color }}>
                        <span aria-hidden="true">{initial}</span>
                        {current && (
                          <span class="z-app-menu-current-badge">
                            <Icon name="check" size={11} />
                          </span>
                        )}
                        {sharedBy && (
                          <span class="z-app-menu-person-badge">
                            <Avatar name={sharedBy} size={16} />
                          </span>
                        )}
                      </span>
                      <span>{label}</span>
                    </a>
                  ))}
                  {newNoteHref && (
                    <a class="z-app-menu-tile" href={newNoteHref} onClick={close}>
                      <span class="z-app-menu-note-icon z-app-menu-new-note">
                        <Icon name="plus" size={22} />
                      </span>
                      <span>新しいノート</span>
                    </a>
                  )}
                </div>
              )}
              {allNotesHref && (
                <a class="z-app-menu-all-notes" href={allNotesHref} onClick={close}>
                  すべてのノートを見る
                </a>
              )}
            </section>
          )}
        </div>
      )}
    </div>
  );
}
