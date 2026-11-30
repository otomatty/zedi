import type { JSX } from "hono/jsx/dom/jsx-runtime";
import { Avatar } from "./Avatar";
import { Button, LinkButton } from "./Button";
import { usePopover } from "./usePopover";

/** Account details and actions shown in the header. */
export interface AccountMenuProps {
  name: string;
  email: string;
  color?: string;
  online: boolean;
  signingOut?: boolean;
  onSignOut: () => void;
}

/** Opens the current user's account actions. / ログイン中のアカウント情報と操作を開く。 */
export function AccountMenu({
  name,
  email,
  color,
  online,
  signingOut,
  onSignOut,
}: AccountMenuProps): JSX.Element {
  const { open, close, toggle, rootRef } = usePopover();
  return (
    <div class="z-app-menu" ref={rootRef}>
      <button
        type="button"
        class="z-icon-button z-icon-button-round z-account-trigger"
        aria-label="アカウント"
        aria-expanded={String(open)}
        aria-haspopup="dialog"
        onClick={toggle}
      >
        <Avatar name={name} color={color} />
      </button>
      {open && (
        <div class="z-app-menu-panel z-account-panel" role="dialog" aria-label="アカウント">
          <div class="z-account-details">
            <strong>{name}</strong>
            <span data-testid="account-email">{email}</span>
          </div>
          <div
            class="z-account-actions"
            onClick={(event: MouseEvent) => {
              if ((event.target as Element)?.closest("a")) close();
            }}
          >
            <LinkButton href="/settings/security" icon="shield" variant="ghost">
              セキュリティ
            </LinkButton>
            <Button
              variant="ghost"
              disabled={!online || signingOut}
              title={
                online ? undefined : "オフライン中は未同期の変更を守るためサインアウトできません"
              }
              onClick={onSignOut}
            >
              サインアウト
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}
