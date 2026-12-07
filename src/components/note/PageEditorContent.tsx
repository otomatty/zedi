import React, { useRef, useCallback } from "react";
import type { MutableRefObject } from "react";
import TiptapEditor from "@/components/editor/TiptapEditor";
import type { ContentError } from "@/components/editor/TiptapEditor/useContentSanitizer";
import type { CollaborationConfig } from "@/components/editor/TiptapEditor/types";
import type { PageActionHubHandle } from "@/components/editor/PageActionHub/types";
import { SourceUrlBadge } from "@/components/editor/SourceUrlBadge";
import { LinkedPagesSection } from "@/components/page/LinkedPagesSection";
import { LintSuggestions } from "@/components/page/LintSuggestions";
import Container from "@/components/layout/Container";
import type { UseCollaborationReturn } from "@/lib/collaboration/types";
import { PageTitleBlock } from "./PageTitleBlock";
import { EditorSkeleton } from "./EditorSkeleton";

/** 初期同期中(isInitialSyncPending)は本文エディタをマウントしない。同期で上書きされる空の Y.Doc に入力させないため(Issue #880)。 */
function getCollaborationState(collaboration: UseCollaborationReturn | undefined): {
  useCollaborationMode: boolean;
  isInitialSyncPending: boolean;
  collaborationConfig: CollaborationConfig | undefined;
} {
  const ydoc = collaboration?.ydoc;
  const xmlFragment = collaboration?.xmlFragment;
  const collaborationUser = collaboration?.collaborationUser;
  if (!collaboration || !ydoc || !xmlFragment || !collaborationUser) {
    return {
      useCollaborationMode: false,
      isInitialSyncPending: false,
      collaborationConfig: undefined,
    };
  }
  const config: CollaborationConfig = {
    ydoc,
    xmlFragment,
    awareness: collaboration.awareness,
    user: collaborationUser,
    updateCursor: collaboration.updateCursor,
    updateSelection: collaboration.updateSelection,
    isSynced: collaboration.isSynced,
  };
  return {
    useCollaborationMode: true,
    isInitialSyncPending: !collaboration.isSynced,
    collaborationConfig: config,
  };
}

interface PageEditorContentProps {
  content: string;
  title: string;
  sourceUrl?: string;
  currentPageId: string | null;
  pageId: string;
  isNewPage: boolean;
  isReadOnly?: boolean;
  isSyncingLinks?: boolean;
  linkedPagesMode?: "repo" | "api";
  showToolbar?: boolean;
  onContentChange: (content: string) => void;
  onContentError: (error: ContentError | null) => void;
  onTitleChange?: (value: string) => void;
  errorMessage?: string | null;
  collaboration?: UseCollaborationReturn;
  initialContent?: string;
  onInitialContentApplied?: () => void;
  insertAtCursorRef?: MutableRefObject<((content: unknown) => boolean) | null>;
  pageActionHubRef?: MutableRefObject<PageActionHubHandle | null>;
  /** null は個人ページ、文字列はそのノート内に WikiLink 候補を限定する(Issue #713 Phase 4)。 */
  pageNoteId?: string | null;
  bottomBarTrailingAction?: React.ReactNode;
}

export const PageEditorContent: React.FC<PageEditorContentProps> = ({
  content,
  title,
  sourceUrl,
  currentPageId,
  pageId,
  isNewPage,
  isReadOnly,
  isSyncingLinks = false,
  linkedPagesMode = "repo",
  showToolbar = true,
  onContentChange,
  onContentError,
  onTitleChange,
  errorMessage = null,
  collaboration,
  initialContent,
  onInitialContentApplied,
  insertAtCursorRef,
  pageActionHubRef,
  pageNoteId = null,
  bottomBarTrailingAction,
}) => {
  const isEditorReadOnly = isReadOnly ?? false;

  const contentFocusRef = useRef<(() => void) | null>(null);
  const focusContent = useCallback(() => {
    contentFocusRef.current?.();
  }, []);

  const { useCollaborationMode, isInitialSyncPending, collaborationConfig } =
    getCollaborationState(collaboration);
  // Issue #880: `isSynced` を満たすまで本文 editor を表示しない。`ydoc/xmlFragment`
  // は HocuspocusProvider の初期同期完了より前に作られるため、ここを編集可能条件に
  // すると空 Y.Doc に入力できてしまい、その直後に届く remote update と競合する。
  // タイトル input は `pages.title` 列に独立して保存され Y.Doc とは無関係なため、
  // 初期同期中も編集可能にしておく（保存レースは発生しない）。
  //
  // Issue #880: keep the body editor unmounted until the initial Y.Doc sync
  // completes. Using `ydoc/xmlFragment` presence alone would let users type
  // into an empty Y.Doc that is about to be overwritten by the remote sync.
  // Title input persists into `pages.title` (separate from Y.Doc) so there is
  // no race and it can remain editable during sync.
  const showCollaborationLoading = Boolean(
    collaboration && (!useCollaborationMode || isInitialSyncPending),
  );
  const showEditor = (useCollaborationMode && !isInitialSyncPending) || !collaboration;

  return (
    <div className="flex-1 pt-6 pb-32">
      <Container>
        {/* ページタイトル / Page title */}
        <div className="flex items-start gap-3 pt-6 pb-2">
          <div className="min-w-0 flex-1">
            <PageTitleBlock
              title={title}
              onTitleChange={onTitleChange}
              isReadOnly={isEditorReadOnly}
              errorMessage={errorMessage}
              onEnterMoveToContent={!isEditorReadOnly ? focusContent : undefined}
            />
          </div>
        </div>

        {/* Source URL Badge - クリップしたページの場合に表示 */}
        {sourceUrl && <SourceUrlBadge sourceUrl={sourceUrl} />}

        {/* エディター（コラボ初期同期中はスケルトンを表示）
            Editor (shows a skeleton while the initial collaboration sync is pending). */}
        <div className="relative">
          {showCollaborationLoading && <EditorSkeleton />}
          {showEditor && (
            <>
              <TiptapEditor
                content={content}
                onChange={onContentChange}
                autoFocus={isNewPage}
                className="min-h-[calc(100vh-200px)]"
                pageId={currentPageId || pageId || undefined}
                pageTitle={title}
                isReadOnly={isEditorReadOnly}
                showToolbar={showToolbar}
                onContentError={onContentError}
                collaborationConfig={collaborationConfig}
                focusContentRef={contentFocusRef}
                insertAtCursorRef={insertAtCursorRef}
                pageActionHubRef={pageActionHubRef}
                initialContent={initialContent}
                onInitialContentApplied={onInitialContentApplied}
                pageNoteId={pageNoteId}
                bottomBarTrailingAction={bottomBarTrailingAction}
              />
            </>
          )}
        </div>

        {/* Linked Pages Section
            ゴーストリンクは編集可能なときだけ表示する。`isEditorReadOnly` は
            読み取り専用ページ（公開ゲスト閲覧など）で true になるため、
            それらの経路では `useCreatePage` mutation を呼び得ない UI を出さない。
            Ghost links render only while the editor is writable. `isEditorReadOnly`
            covers guest public views, which must not expose the authenticated
            `useCreatePage` mutation. */}
        {currentPageId && (
          <LinkedPagesSection
            pageId={currentPageId}
            isSyncingLinks={isSyncingLinks}
            mode={linkedPagesMode}
            showGhostLinks={!isEditorReadOnly}
          />
        )}

        {/* Lint Suggestions */}
        {currentPageId && <LintSuggestions pageId={currentPageId} />}
      </Container>
    </div>
  );
};
