export interface Conversation {
  id: string; // UUID
  title: string; // 自動生成タイトル
  /** 旧形式のフラット履歴。読み込み時に `messageMap` へ移行する。`messageMap` があればそちらを優先。 */
  messages?: ChatMessage[];
  messageMap?: MessageMap;
  rootMessageId?: string | null;
  activeLeafId?: string | null;
  pageContext?: PageContextSnapshot; // 会話開始時のコンテキストスナップショット
  createdAt: number;
  updatedAt: number;
}

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  content: string; // テキスト（Markdown）
  actions?: ChatAction[]; // AI提案のアクションカード
  referencedPages?: ReferencedPage[]; // このメッセージに添付された参照ページ
  modelDisplayName?: string;
  timestamp: number;
  isStreaming?: boolean;
  error?: string;
}

export interface TreeChatMessage extends ChatMessage {
  parentId: string | null;
}

export type MessageMap = Record<string, TreeChatMessage>;

export interface ChatTreeState {
  messageMap: MessageMap;
  rootMessageId: string | null;
  activeLeafId: string | null;
}

export type ChatAction =
  | CreatePageAction
  | AppendToPageAction
  | CreateMultiplePagesAction
  | SuggestWikiLinksAction;

export interface CreatePageAction {
  type: "create-page";
  title: string;
  content: string; // Markdown
  outline?: string;
  suggestedLinks: string[]; // WikiLink 候補
  reason: string; // AI がなぜ提案したかの説明
}

export interface AppendToPageAction {
  type: "append-to-page";
  pageTitle: string; // クライアントでタイトル→ID解決する
  pageId?: string; // 既存解決時は省略可
  content: string;
  reason: string;
}

export interface CreateMultiplePagesAction {
  type: "create-multiple-pages";
  pages: Array<{
    title: string;
    content: string;
    suggestedLinks: string[];
  }>;
  linkStructure: Array<{ from: string; to: string }>;
  reason: string;
}

export interface SuggestWikiLinksAction {
  type: "suggest-wiki-links";
  links: Array<{
    keyword: string;
    existingPageId?: string; // 既存ページがある場合のID
    existingPageTitle?: string;
  }>;
  reason: string;
}

export interface ReferencedPage {
  id: string;
  title: string;
}

export interface AIChatDetailLocationState {
  initialMessage?: string;
  initialReferencedPages?: ReferencedPage[];
}

export const ZEDI_PAGE_MIME_TYPE = "application/x-zedi-page";

export const MAX_REFERENCED_PAGES = 5;

export interface PageContext {
  type: "editor" | "home" | "search" | "other";
  pageId?: string;
  /** ノート内に表示している linked personal page は `undefined` のままにする。 */
  noteId?: string;
  pageTitle?: string;
  pageContent?: string;
  pageFullContent?: string;
  recentPageTitles?: string[];
  searchQuery?: string;
}

export interface PageContextSnapshot {
  type: PageContext["type"];
  pageId?: string;
  pageTitle?: string;
}
