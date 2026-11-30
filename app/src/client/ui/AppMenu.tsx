import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { usePopover } from "./usePopover";
import { Avatar } from "./Avatar";
import { Icon, type IconName } from "./Icon";
import { IconButton } from "./IconButton";

/** A destination in the launcher. */
export interface AppMenuItem {
  href: string;
  label: string;
  icon: IconName;
  tone?: "accent" | "ok";
  current?: boolean;
}

/** A note and the details used to identify it in the launcher. */
export interface AppMenuNote {
  href: string;
  label: string;
  initial: string;
  color: string;
  current?: boolean;
  sharedBy?: string;
}

/** Destinations and notes available from the launcher. */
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
