import { Image as ImageIcon, Wand2 } from "lucide-react";
import { ThumbnailSearchAction } from "./actions/ThumbnailSearchAction";
import { ThumbnailGenerateAction } from "./actions/ThumbnailGenerateAction";
import type { PageAction, PageActionContext } from "./types";

function isThumbnailActionAvailable(ctx: PageActionContext): boolean {
  if (ctx.isReadOnly) return false;
  if (!ctx.isSignedIn) return false;
  if (ctx.hasThumbnail) return false;
  if (ctx.pageTitle.trim().length === 0) return false;
  return true;
}

// 配列順が一覧グリッドの表示順になる。
export const PAGE_ACTIONS: ReadonlyArray<PageAction> = [
  {
    id: "thumbnail.search",
    labelI18nKey: "editor.pageActionHub.actions.thumbnailSearch.label",
    descriptionI18nKey: "editor.pageActionHub.actions.thumbnailSearch.description",
    icon: ImageIcon,
    category: "thumbnail",
    insertStrategy: "head",
    isAvailable: isThumbnailActionAvailable,
    Component: ThumbnailSearchAction,
  },
  {
    id: "thumbnail.generate",
    labelI18nKey: "editor.pageActionHub.actions.thumbnailGenerate.label",
    descriptionI18nKey: "editor.pageActionHub.actions.thumbnailGenerate.description",
    icon: Wand2,
    category: "thumbnail",
    insertStrategy: "head",
    isAvailable: isThumbnailActionAvailable,
    Component: ThumbnailGenerateAction,
  },
];

export function getAvailablePageActions(ctx: PageActionContext): PageAction[] {
  return PAGE_ACTIONS.filter((action) => action.isAvailable(ctx));
}

export function getPageActionById(id: string): PageAction | undefined {
  return PAGE_ACTIONS.find((action) => action.id === id);
}
