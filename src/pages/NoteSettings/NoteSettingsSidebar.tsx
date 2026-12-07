import React from "react";
import { NavLink } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { cn } from "@zedi/ui";
import {
  AtSign,
  Filter,
  Globe,
  Link2,
  Settings as SettingsIcon,
  Trash2,
  UsersRound,
} from "lucide-react";

export interface NoteSettingsNavItem {
  key: "general" | "visibility" | "members" | "links" | "domains" | "filter-bar" | "danger";
  labelI18nKey: string;
  Icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  variant?: "danger";
}

/**
 * `visibleFor` に列挙したロールにのみ表示する。owner: 全項目、editor: visibility / members / links / domains(read-only)、
 * viewer: visibility のみ。
 */
type SidebarRole = "owner" | "editor" | "viewer";
type NavItemSpec = NoteSettingsNavItem & { visibleFor: ReadonlyArray<SidebarRole> };

const NAV_ITEMS: NavItemSpec[] = [
  {
    key: "general",
    labelI18nKey: "notes.settingsNav.general",
    Icon: SettingsIcon,
    visibleFor: ["owner"],
  },
  {
    key: "visibility",
    labelI18nKey: "notes.settingsNav.visibility",
    Icon: Globe,
    visibleFor: ["owner", "editor", "viewer"],
  },
  {
    key: "members",
    labelI18nKey: "notes.settingsNav.members",
    Icon: UsersRound,
    visibleFor: ["owner", "editor"],
  },
  {
    key: "links",
    labelI18nKey: "notes.settingsNav.links",
    Icon: Link2,
    visibleFor: ["owner", "editor"],
  },
  {
    key: "domains",
    labelI18nKey: "notes.settingsNav.domains",
    Icon: AtSign,
    visibleFor: ["owner", "editor"],
  },
  {
    key: "filter-bar",
    labelI18nKey: "notes.settingsNav.filterBar",
    Icon: Filter,
    visibleFor: ["owner"],
  },
  {
    key: "danger",
    labelI18nKey: "notes.settingsNav.danger",
    Icon: Trash2,
    variant: "danger",
    visibleFor: ["owner"],
  },
];

export interface NoteSettingsSidebarProps {
  noteId: string;
  sidebarRole: SidebarRole;
}

export const NoteSettingsSidebar: React.FC<NoteSettingsSidebarProps> = ({
  noteId,
  sidebarRole,
}) => {
  const { t } = useTranslation();
  const visible = NAV_ITEMS.filter((item) => item.visibleFor.includes(sidebarRole));

  return (
    <nav
      aria-label={t("notes.settingsNav.ariaLabel")}
      className="flex [scrollbar-width:none] gap-1 overflow-x-auto overscroll-x-contain py-1 [-ms-overflow-style:none] md:flex-col md:gap-0.5 md:overflow-visible md:py-0 [&::-webkit-scrollbar]:hidden"
    >
      {visible.map(({ key, labelI18nKey, Icon, variant }) => (
        <NavLink
          key={key}
          to={`/notes/${noteId}/settings/${key}`}
          end
          className={({ isActive }) =>
            cn(
              "hover:bg-muted focus-visible:ring-ring inline-flex shrink-0 items-center gap-2 rounded-md px-3 py-1.5 text-sm transition-colors focus-visible:ring-2 focus-visible:outline-none",
              isActive
                ? variant === "danger"
                  ? "bg-destructive/10 text-destructive font-medium"
                  : "bg-accent text-foreground font-medium"
                : variant === "danger"
                  ? "text-destructive/80 hover:text-destructive"
                  : "text-muted-foreground",
            )
          }
        >
          <Icon className="h-4 w-4" aria-hidden />
          <span className="whitespace-nowrap">{t(labelI18nKey)}</span>
        </NavLink>
      ))}
    </nav>
  );
};

export default NoteSettingsSidebar;
