import React, { useCallback, useState } from "react";
import { Link } from "react-router-dom";
import {
  Button,
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
  Sheet,
  SheetContent,
  SheetTitle,
  useIsMobile,
} from "@zedi/ui";
import { VisuallyHidden } from "@radix-ui/react-visually-hidden";
import { useTranslation } from "react-i18next";
import { PRIMARY_NAV_ITEMS, type PrimaryNavItem } from "../navigationItems";

const TILE_BASE_CLASS =
  "flex flex-col items-center gap-2 rounded-lg p-3 transition-colors hover:bg-muted data-[highlighted]:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1";
const ICON_WRAP_CLASS = "bg-muted h-10 w-10 rounded-lg flex items-center justify-center";
const LABEL_CLASS = "text-xs font-medium";

const DotGridIcon: React.FC<{ className?: string }> = ({ className }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    aria-hidden="true"
    focusable="false"
    className={className}
  >
    <circle cx="5" cy="5" r="1.75" />
    <circle cx="12" cy="5" r="1.75" />
    <circle cx="19" cy="5" r="1.75" />
    <circle cx="5" cy="12" r="1.75" />
    <circle cx="12" cy="12" r="1.75" />
    <circle cx="19" cy="12" r="1.75" />
    <circle cx="5" cy="19" r="1.75" />
    <circle cx="12" cy="19" r="1.75" />
    <circle cx="19" cy="19" r="1.75" />
  </svg>
);

interface NavTileProps {
  entry: PrimaryNavItem;
  label: string;
  onNavigate: () => void;
  as: "menuitem" | "link";
}

const NavTile: React.FC<NavTileProps> = ({ entry, label, onNavigate, as }) => {
  const Icon = entry.icon;

  if (as === "menuitem") {
    return (
      <DropdownMenuItem
        asChild
        onSelect={onNavigate}
        className={cn("cursor-pointer p-0 focus:bg-transparent focus:text-inherit")}
      >
        <Link to={entry.path} className={TILE_BASE_CLASS}>
          <span className={ICON_WRAP_CLASS}>
            <Icon aria-hidden="true" className="text-muted-foreground h-5 w-5" />
          </span>
          <span className={LABEL_CLASS}>{label}</span>
        </Link>
      </DropdownMenuItem>
    );
  }

  return (
    <Link to={entry.path} onClick={onNavigate} className={TILE_BASE_CLASS}>
      <span className={ICON_WRAP_CLASS}>
        <Icon aria-hidden="true" className="text-muted-foreground h-5 w-5" />
      </span>
      <span className={LABEL_CLASS}>{label}</span>
    </Link>
  );
};

interface NavGridProps {
  onNavigate: () => void;
  as: "menuitem" | "link";
}

const NavGrid: React.FC<NavGridProps> = ({ onNavigate, as }) => {
  const { t } = useTranslation();
  return (
    <div className="grid grid-cols-3 gap-2 p-2">
      {PRIMARY_NAV_ITEMS.map((entry) => (
        <NavTile
          key={entry.path}
          entry={entry}
          label={t(entry.i18nKey)}
          onNavigate={onNavigate}
          as={as}
        />
      ))}
    </div>
  );
};

const NavTrigger = React.forwardRef<
  HTMLButtonElement,
  React.ComponentPropsWithoutRef<typeof Button>
>((props, ref) => {
  const { t } = useTranslation();
  return (
    <Button
      ref={ref}
      variant="ghost"
      size="icon"
      // Override Button's base `[&_svg]:size-4` so the trigger icon renders at
      // its intended size instead of being shrunk to 16px.
      // Button の基底クラス `[&_svg]:size-4` を上書きして、トリガーアイコンを
      // 16px に縮められないよう本来のサイズで表示する。
      className="h-12 w-12 [&_svg]:size-6"
      aria-label={t("nav.menu")}
      {...props}
    >
      <DotGridIcon />
    </Button>
  );
});
NavTrigger.displayName = "NavTrigger";

const DesktopNavigationMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <NavTrigger />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" sideOffset={8} className="w-64 p-0">
        <NavGrid onNavigate={close} as="menuitem" />
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

const MobileNavigationMenu: React.FC = () => {
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);
  const { t } = useTranslation();
  const sheetTitle = t("nav.menu");

  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <NavTrigger onClick={() => setOpen(true)} />
      <SheetContent side="right" className="w-3/4 max-w-sm p-4">
        <VisuallyHidden>
          <SheetTitle>{sheetTitle}</SheetTitle>
        </VisuallyHidden>
        <NavGrid onNavigate={close} as="link" />
      </SheetContent>
    </Sheet>
  );
};

export const NavigationMenu: React.FC = () => {
  const isMobile = useIsMobile();
  return isMobile ? <MobileNavigationMenu /> : <DesktopNavigationMenu />;
};
