import type { Child } from "hono/jsx/dom";
import { AppMenu, type AppMenuProps } from "./AppMenu";
import { AccountMenu, type AccountMenuProps } from "./AccountMenu";
import { Button } from "./Button";
import { SearchTrigger } from "./SearchTrigger";

interface AppHeaderProps {
  lead: Child;
  onOpenSearch: () => void;
  actions?: Child;
  onNewPage?: () => void;
  newPageLabel?: string;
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
  menu,
  user,
}: AppHeaderProps) {
  return (
    <header class="z-app-header">
      <div class="z-app-header-lead">{lead}</div>
      <SearchTrigger onOpen={onOpenSearch} />
      <div class="z-app-header-actions">
        {actions}
        {onNewPage && (
          <Button variant="primary" icon="plus" onClick={onNewPage} data-testid="new-page">
            {newPageLabel}
          </Button>
        )}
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
export function Breadcrumb({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav class="z-breadcrumb" aria-label="現在地">
      {items.map(({ label, href, color }, index) => {
        const current = index === items.length - 1 ? "page" : undefined;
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
              <span aria-current={current}>{label}</span>
            ) : (
              <a href={href} aria-current={current}>
                {label}
              </a>
            )}
          </span>
        );
      })}
    </nav>
  );
}
