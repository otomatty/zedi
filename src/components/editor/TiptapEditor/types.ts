import type { MutableRefObject, ReactNode } from "react";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";
import type { PageActionHubHandle } from "../PageActionHub/types";

export interface CollaborationConfig {
  ydoc: Y.Doc;
  xmlFragment: Y.XmlFragment;
  /** 協調モードでは必須。ローカルモード（WebSocket なし）では undefined。 */
  awareness?: Awareness;
  user: { name: string; color: string };
  updateCursor: (anchor: number, head: number) => void;
  updateSelection: (from: number, to: number) => void;
  /** 初期同期の完了前は入力を止め、同期後に一度だけ正規化（WikiLink mark 化など）を行うために使う（Issue #880）。 */
  isSynced: boolean;
}

export interface TiptapEditorProps {
  content: string;
  onChange: (content: string) => void;
  placeholder?: string;
  className?: string;
  autoFocus?: boolean;
  pageId?: string;
  pageTitle?: string;
  isReadOnly?: boolean;
  showToolbar?: boolean;
  onContentError?: (error: ContentError | null) => void;
  /** リアルタイムコラボレーション（Y.js）有効時のみ渡す。渡すと content は Y.Doc から取得する。 */
  collaborationConfig?: CollaborationConfig;
  /** editor 準備後に ref.current へ focus() を代入する。 */
  focusContentRef?: MutableRefObject<(() => void) | null>;
  /** editor 準備後に代入される。TipTap の `insertContent` に渡せる任意のコンテンツを受け取る。 */
  insertAtCursorRef?: MutableRefObject<((content: unknown) => boolean) | null>;
  pageActionHubRef?: MutableRefObject<PageActionHubHandle | null>;
  /** Y.Doc が空のときに一度だけ反映する Tiptap JSON 文字列。 */
  initialContent?: string;
  onInitialContentApplied?: () => void;
  /** `null` は個人ページ、文字列はノート所属ページ。WikiLink 候補・解決のスコープに使う（Issue #713 Phase 4）。 */
  pageNoteId?: string | null;
  bottomBarTrailingAction?: ReactNode;
}

export interface ContentError {
  message: string;
  removedNodeTypes: string[];
  removedMarkTypes: string[];
  wasSanitized: boolean;
}

export interface SuggestionItem {
  title: string;
  exists: boolean;
}

export interface FloatingPosition {
  top: number;
  left: number;
}

export interface WikiLinkSuggestionHandle {
  onKeyDown: (event: KeyboardEvent) => boolean;
}
