import { NotebookPen, FileText, Sparkles } from "lucide-react";
import { matchPath } from "react-router-dom";
import type React from "react";

export interface PrimaryNavItem {
  path: string;
  icon: React.ComponentType<React.SVGProps<SVGSVGElement>>;
  i18nKey: string;
  matchPaths?: readonly string[];
}

export const PRIMARY_NAV_ITEMS: readonly PrimaryNavItem[] = [
  // /notes/me はデフォルトノートへ再ルーティングされるため、アクティブ判定は /notes/me の完全一致のみにする(他のノート閲覧中に点灯させない。Issue #825)。
  { path: "/notes/me", icon: NotebookPen, i18nKey: "nav.myNote" },
  {
    path: "/notes",
    icon: FileText,
    i18nKey: "nav.notes",
    matchPaths: ["/notes", "/notes/discover"],
  },
  {
    path: "/ai",
    icon: Sparkles,
    i18nKey: "nav.ai",
    matchPaths: ["/ai", "/ai/:conversationId", "/ai/history"],
  },
] as const;

export function isPrimaryNavActive(item: PrimaryNavItem, pathname: string): boolean {
  const patterns = item.matchPaths ?? [item.path];
  return patterns.some((pattern) => matchPath({ path: pattern, end: true }, pathname) != null);
}
