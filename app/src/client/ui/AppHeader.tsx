import type { JSX } from "hono/jsx/dom/jsx-runtime";
import type { Child } from "hono/jsx/dom";
import { useMemo, useSyncExternalStore } from "hono/jsx/dom";
import { AppMenu, type AppMenuProps } from "./AppMenu";
import { AccountMenu, type AccountMenuProps } from "./AccountMenu";
import { Button } from "./Button";
import { IconButton } from "./IconButton";
import { SearchTrigger } from "./SearchTrigger";

interface AppHeaderProps {
  lead: Child;
  onOpenSearch: () => void;
  actions?: Child;
  onNewPage?: () => void;
  newPageLabel?: string;
  compactNewPage?: boolean;
  menu: AppMenuProps;
  user: AccountMenuProps;
}

/** Lays out location, search and app actions in a shared header. / 現在地・検索・アプリ操作を並べる共通ヘッダー。 */
export function AppHeader({
  lead,
  onOpenSearch,
  actions,
  onNewPage,
  newPageLabel = "新しいページ",
  compactNewPage = false,
  menu,
  user,
}: AppHeaderProps): JSX.Element {
  const viewport = useMemo(() => {
    const query = window.matchMedia(compactNewPage ? "(max-width: 1280px)" : "(max-width: 640px)");
    return {
      subscribe: (notify: () => void) => {
        query.addEventListener("change", notify);
        return () => query.removeEventListener("change", notify);
      },
      snapshot: () => query.matches,
    };
  }, [compactNewPage]);
  const iconOnly = useSyncExternalStore(viewport.subscribe, viewport.snapshot);

  return (
    <header class="z-app-header">
      <div class="z-app-header-lead">{lead}</div>
      <SearchTrigger onOpen={onOpenSearch} />
      <div class="z-app-header-actions">
        {actions}
        {onNewPage &&
          (iconOnly ? (
            <IconButton icon="plus" label={newPageLabel} variant="filled" onClick={onNewPage} />
          ) : (
            <Button variant="primary" icon="plus" onClick={onNewPage} data-testid="new-page">
              {newPageLabel}
            </Button>
          ))}
        <AppMenu {...menu} />
        <AccountMenu {...user} />
      </div>
    </header>
  );
}

interface BreadcrumbItem {
  label: string;
  href?: string;
  color?: string;
}

/** Shows the path to the current location with links where available. / リンクを添えて現在地までの経路を表示する。 */
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }): JSX.Element {
  return (
    <nav class="z-breadcrumb" aria-label="現在地">
      {items.map(({ label, href, color }, index) => {
        const current = index === items.length - 1 ? "page" : undefined;
        const titleClass = current ? "z-breadcrumb-title" : undefined;
        return (
          <span key={index} class="z-breadcrumb-part">
            {index > 0 && (
              <span class="z-breadcrumb-separator" aria-hidden="true">
                {" "}
                /{" "}
              </span>
            )}
            {index === 0 && color && (
              <span
                class="z-breadcrumb-color"
                style={{ backgroundColor: color }}
                aria-hidden="true"
              />
            )}
            {href === undefined ? (
              <span class={titleClass} aria-current={current}>
                {label}
              </span>
            ) : (
              <a href={href} class={titleClass} aria-current={current}>
                {label}
              </a>
            )}
          </span>
        );
      })}
    </nav>
  );
}
