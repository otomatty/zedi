import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { usePopover } from "./usePopover";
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
  onNewNote?: () => void;
  allNotesHref?: string;
  defaultOpen?: boolean;
}

export function AppMenu({
  items,
  notes = [],
  onNewNote,
  allNotesHref,
  defaultOpen = false,
}: AppMenuProps): JSX.Element {
  const { open, close, toggle, rootRef } = usePopover(defaultOpen);
  return (
    <div class="z-app-menu" ref={rootRef}>
      <IconButton
        variant="round"
        icon="apps"
        label="移動先のメニュー"
        haspopup="dialog"
        expanded={open}
        onClick={toggle}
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
          {(notes.length > 0 || onNewNote || allNotesHref) && (
            <section class="z-app-menu-notes">
              <h2 class="z-app-menu-section-title">ノート</h2>
              {(notes.length > 0 || onNewNote) && (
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
                  {onNewNote && (
                    <button
                      type="button"
                      class="z-app-menu-tile"
                      onClick={() => {
                        // タイルはメニューと一緒に消えるので、ダイアログを閉じたときの戻り先を先に移す
                        rootRef.current?.querySelector("button")?.focus();
                        close();
                        onNewNote();
                      }}
                    >
                      <span class="z-app-menu-note-icon z-app-menu-new-note">
                        <Icon name="plus" size={22} />
                      </span>
                      <span>新しいノート</span>
                    </button>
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
