import React, { useMemo } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "@zedi/ui";
import { PageLoadingOrDenied } from "@/components/layout/PageLoadingOrDenied";
import { usePagePublicContent } from "@/hooks/pages/usePagePublicContent";
import { ApiError } from "@/lib/api";
import { convertMarkdownToTiptapContent } from "@/lib/markdownToTiptap";
import type { Page } from "@/types/page";
import { PageEditorContent } from "./PageEditorContent";

const NOOP = (): void => undefined;

export interface NotePagePublicViewProps {
  pageId: string;
  page: Page;
}

/** content_text は Hocuspocus 側が作るプレーンテキスト射影で、太字・リンク等のマークは欠落している。再現度が必要なら公開エンドポイントを Tiptap JSON 返却へ拡張する。useCollaboration は呼ばない(WebSocket を張らない)。 */
export const NotePagePublicView: React.FC<NotePagePublicViewProps> = ({ pageId, page }) => {
  const { t } = useTranslation();

  // クエリキー (`["page-public-content", pageId]`) は `usePagePublicContent`
  // が定義しており、`NotePageReadOnly` の Markdown export 経路と共有される。
  // The shared query key lives in `usePagePublicContent` and is reused by
  // `NotePageReadOnly` so Markdown export and the rendered body never drift
  // apart (Codex P1 review on PR #893).
  const { data, isLoading, error, refetch } = usePagePublicContent(pageId);

  // `PageEditorContent.content` は `useContentSanitizer` 内で `JSON.parse` される
  // Tiptap JSON 前提のため、プレーンテキストの `content_text` を直接渡すと解析
  // エラーになる。`convertMarkdownToTiptapContent` で paragraph 列の doc に変換
  // してから渡す。`dropLeadingH1` は付けない (人手入力経路と同じ扱い)。
  //
  // `PageEditorContent.content` expects a JSON-stringified Tiptap doc (it is
  // parsed via `JSON.parse` inside `useContentSanitizer`). Convert the plain
  // text to a paragraph-only doc here. `dropLeadingH1` is left off to match
  // the human-input path's behavior.
  // React Compiler が依存配列を狭く解釈できるよう一度ローカル変数に取り出す。
  // Pull the value into a local first so React Compiler can infer the dep
  // precisely (it can't trace optional chaining inside the deps array).
  const contentText = data?.content_text ?? null;
  const tiptapContent = useMemo(
    () => (contentText ? convertMarkdownToTiptapContent(contentText) : ""),
    [contentText],
  );

  if (isLoading) {
    return (
      <PageLoadingOrDenied>
        <p className="text-muted-foreground text-sm">{t("common.loading")}</p>
      </PageLoadingOrDenied>
    );
  }

  if (error) {
    const status = error instanceof ApiError ? error.status : 0;
    const message =
      status === 404
        ? "ページが見つかりません"
        : status === 403
          ? "閲覧権限がありません"
          : "ページの読み込みに失敗しました";
    const showRetry = status !== 404 && status !== 403;
    return (
      <PageLoadingOrDenied>
        <p className="text-muted-foreground text-sm">{message}</p>
        {showRetry && (
          <Button onClick={() => void refetch()} aria-label={t("common.retry", "Retry")}>
            {t("common.retry", "Retry")}
          </Button>
        )}
      </PageLoadingOrDenied>
    );
  }

  return (
    <PageEditorContent
      content={tiptapContent}
      title={data?.title ?? page.title ?? ""}
      sourceUrl={page.sourceUrl}
      // ゲスト向けでも `LinkedPagesSection` を描画するため `currentPageId` を
      // 渡す。リンク一覧は `linkedPagesMode="api"` で公開 API 経路を使う。
      // `LintSuggestions` は内部で `useAuth().isSignedIn` を確認し、ゲスト時は
      // 描画しない。
      //
      // Pass `currentPageId` so `LinkedPagesSection` can render for guests;
      // the section switches to the `/public-links` API path via
      // `linkedPagesMode="api"`. `LintSuggestions` self-gates on
      // `useAuth().isSignedIn` and renders nothing for unauthenticated callers.
      currentPageId={page.id}
      pageId={page.id}
      isNewPage={false}
      isReadOnly
      linkedPagesMode="api"
      showToolbar={false}
      onContentChange={NOOP}
      onContentError={NOOP}
      pageNoteId={page.noteId}
    />
  );
};

export default NotePagePublicView;
