import type { IconName } from "../ui/Icon";

export interface SlashItem {
  id: "heading1" | "heading2" | "bulletList" | "codeBlock" | "blockquote" | "divider" | "image";
  title: string;
  keywords: string[];
  icon?: IconName;
  hint?: string;
}

export const SLASH_ITEMS: readonly SlashItem[] = [
  { id: "heading1", title: "見出し 1", keywords: ["h1", "heading"] },
  { id: "heading2", title: "見出し 2", keywords: ["h2", "heading"] },
  { id: "bulletList", title: "箇条書き", keywords: ["list", "bullet", "ul"] },
  { id: "codeBlock", title: "コードブロック", keywords: ["code", "pre"] },
  { id: "blockquote", title: "引用", keywords: ["quote", "blockquote"] },
  { id: "divider", title: "区切り線", keywords: ["hr", "divider"] },
  {
    id: "image",
    title: "画像",
    keywords: ["image", "img", "picture", "photo"],
    icon: "image",
    hint: "ファイル・URL",
  },
];

// タイトルは部分一致、キーワードは前方一致(大文字小文字を区別しない)。
export function filterSlashItems(query: string): SlashItem[] {
  const needle = query.trim().toLowerCase();
  if (needle === "") return [...SLASH_ITEMS];
  return SLASH_ITEMS.filter(
    (item) =>
      item.title.toLowerCase().includes(needle) || item.keywords.some((k) => k.startsWith(needle)),
  );
}
