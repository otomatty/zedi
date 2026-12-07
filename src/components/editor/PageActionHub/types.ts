import type { LucideIcon } from "lucide-react";
import type React from "react";

export interface PageActionContext {
  pageTitle: string;
  isReadOnly: boolean;
  isSignedIn: boolean;
  hasThumbnail: boolean;
  insertThumbnail: (imageUrl: string, alt: string, previewUrl?: string) => void;
}

export type PageActionView = { kind: "list" } | { kind: "detail"; actionId: string };

export interface PageActionHubHandle {
  open: () => void;
  close: () => void;
}

export interface PageActionComponentProps {
  ctx: PageActionContext;
  onClose: () => void;
  onBackToList: () => void;
}

export interface PageAction {
  id: string;
  labelI18nKey: string;
  descriptionI18nKey?: string;
  icon: LucideIcon;
  category: "thumbnail" | "import" | "ai" | "template" | "other";
  // 現状は宣言のみ。実際の挿入位置は ctx 側のメソッド(insertThumbnail 等)が決める。
  insertStrategy: "cursor" | "head" | "custom";
  isAvailable: (ctx: PageActionContext) => boolean;
  Component: React.ComponentType<PageActionComponentProps>;
}
