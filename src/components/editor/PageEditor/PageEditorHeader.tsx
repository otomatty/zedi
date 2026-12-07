import React, { useEffect, useRef, useState } from "react";
import { ArrowLeft, MoreHorizontal } from "lucide-react";
import { Button, cn } from "@zedi/ui";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@zedi/ui";
import Container from "@/components/layout/Container";
import { useTranslation } from "react-i18next";
import { formatTimeAgo } from "@/lib/dateUtils";
import { ConnectionIndicator } from "../ConnectionIndicator";
import { UserAvatars } from "../UserAvatars";
import type { ConnectionStatus } from "@/lib/collaboration/types";
import type { UserPresence } from "@/lib/collaboration/types";

// ヘッダー表示切替の誤反応を避ける最小スクロール量(px)。
const SCROLL_DELTA_THRESHOLD = 6;
// 先頭からこの px 以内では常にヘッダーを表示する。
const SHOW_AT_TOP_PX = 8;

function isScrollableElement(el: HTMLElement): boolean {
  const overflowY = window.getComputedStyle(el).overflowY;
  return overflowY === "auto" || overflowY === "scroll" || overflowY === "overlay";
}

function findScrollableDescendant(el: HTMLElement): HTMLElement | null {
  if (isScrollableElement(el) && el.scrollHeight > el.clientHeight) return el;
  for (const child of Array.from(el.children)) {
    if (!(child instanceof HTMLElement)) continue;
    const found = findScrollableDescendant(child);
    if (found) return found;
  }
  if (isScrollableElement(el)) return el;
  return null;
}

function findScrollContainer(headerEl: HTMLElement): HTMLElement | Window {
  let el: HTMLElement | null = headerEl.parentElement;
  while (el) {
    if (isScrollableElement(el)) return el;
    el = el.parentElement;
  }
  const parent = headerEl.parentElement;
  if (parent) {
    for (const sibling of Array.from(parent.children)) {
      if (sibling === headerEl || !(sibling instanceof HTMLElement)) continue;
      const found = findScrollableDescendant(sibling);
      if (found) return found;
    }
  }
  return window;
}

function getScrollTop(target: HTMLElement | Window): number {
  return target instanceof Window ? window.scrollY : target.scrollTop;
}

export interface PageDetailToolbarAction {
  id: string;
  label: string;
  icon?: React.ComponentType<{ className?: string }>;
  onClick: () => void;
  disabled?: boolean;
  destructive?: boolean;
  separatorBefore?: boolean;
}

interface PageEditorHeaderProps {
  lastSaved?: number | null;
  onBack: () => void;
  menuItems?: PageDetailToolbarAction[];
  supplementalRightContent?: React.ReactNode;
  collaboration?: {
    status: ConnectionStatus;
    isSynced: boolean;
    onlineUsers: UserPresence[];
    onReconnect: () => void;
  };
}

export const PageEditorHeader: React.FC<PageEditorHeaderProps> = ({
  lastSaved,
  onBack,
  menuItems,
  supplementalRightContent,
  collaboration,
}) => {
  const { t } = useTranslation();
  const wrapperRef = useRef<HTMLDivElement>(null);
  const [hidden, setHidden] = useState(false);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;
    const target = findScrollContainer(el);
    let anchorY = getScrollTop(target);

    const handleScroll = () => {
      const current = getScrollTop(target);
      if (current <= SHOW_AT_TOP_PX) {
        setHidden(false);
        anchorY = current;
        return;
      }

      const delta = current - anchorY;
      if (delta > SCROLL_DELTA_THRESHOLD) {
        setHidden(true);
        anchorY = current;
      } else if (delta < -SCROLL_DELTA_THRESHOLD) {
        setHidden(false);
        anchorY = current;
      }
    };

    target.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      target.removeEventListener("scroll", handleScroll);
    };
  }, []);

  useEffect(() => {
    const el = wrapperRef.current;
    if (!el) return;

    el.inert = hidden;
    if (!hidden) return;

    const activeElement = document.activeElement;
    if (activeElement instanceof HTMLElement && el.contains(activeElement)) {
      activeElement.blur();
    }
  }, [hidden]);

  const hasMenu = Boolean(menuItems && menuItems.length > 0);

  return (
    <div
      ref={wrapperRef}
      aria-hidden={hidden || undefined}
      className={cn(
        "bg-background/70 supports-[backdrop-filter]:bg-background/50 sticky top-0 z-20 backdrop-blur transition-transform duration-300 ease-in-out",
        hidden ? "pointer-events-none -translate-y-full" : "translate-y-0",
      )}
    >
      <Container className="flex items-center justify-between gap-4 py-2">
        <Button
          variant="ghost"
          size="icon"
          onClick={onBack}
          aria-label={t("common.back", "Back")}
          className="h-12 w-12 shrink-0"
        >
          <ArrowLeft className="h-5 w-5" />
        </Button>

        <div className="flex items-center gap-2">
          {/* リアルタイムコラボ: 接続状態・オンラインユーザー */}
          {collaboration && (
            <>
              <ConnectionIndicator
                status={collaboration.status}
                isSynced={collaboration.isSynced}
                onReconnect={collaboration.onReconnect}
                className="shrink-0"
              />
              <UserAvatars users={collaboration.onlineUsers} className="shrink-0" />
            </>
          )}
          {lastSaved && (
            <span className="text-muted-foreground hidden text-xs sm:inline">
              {t("editor.savedAt", { relative: formatTimeAgo(lastSaved) })}
            </span>
          )}

          {supplementalRightContent}

          {hasMenu && menuItems && (
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={t("common.moreActions", "More actions")}
                  className="h-12 w-12"
                >
                  <MoreHorizontal className="h-5 w-5" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                {menuItems.map((item) => {
                  const Icon = item.icon;
                  return (
                    <React.Fragment key={item.id}>
                      {item.separatorBefore && <DropdownMenuSeparator />}
                      <DropdownMenuItem
                        onClick={item.onClick}
                        disabled={item.disabled}
                        className={
                          item.destructive ? "text-destructive focus:text-destructive" : undefined
                        }
                      >
                        {Icon && <Icon className="mr-2 h-4 w-4" />}
                        {item.label}
                      </DropdownMenuItem>
                    </React.Fragment>
                  );
                })}
              </DropdownMenuContent>
            </DropdownMenu>
          )}
        </div>
      </Container>
    </div>
  );
};
