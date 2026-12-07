import { useState, useRef, useCallback, useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router-dom";
import { ToastAction, useToast } from "@zedi/ui";
import {
  commitThumbnailFromUrl,
  deleteCommittedThumbnail,
  AuthRedirectError,
  QuotaExceededError,
} from "@/lib/thumbnailCommit";
import { getThumbnailApiBaseUrl } from "@/components/editor/TiptapEditor/thumbnailApiHelpers";
import type { ClippedContent } from "@/lib/webClipper";

function isAuthRedirectError(err: unknown): err is AuthRedirectError {
  return err instanceof AuthRedirectError;
}

function isQuotaExceededError(err: unknown): err is QuotaExceededError {
  return err instanceof QuotaExceededError;
}

/** `onClipped` は Promise を返してよく、解決を await してからダイアログを閉じる。reject 時は開いたままにしてリトライさせる。 */
export interface UseWebClipperDialogSubmitOptions {
  open: boolean;
  initialUrl?: string;
  onOpenChange: (open: boolean) => void;
  onClipped: (
    title: string,
    content: string,
    sourceUrl: string,
    thumbnailUrl?: string | null,
    thumbnailObjectId?: string | null,
  ) => Promise<void> | void;
  setUrl: (url: string) => void;
  resetDialogState: () => void;
  clippedContent: ClippedContent | null;
  hasFreshContent: boolean;
  getTiptapContent: (
    thumbnailUrl?: string | null,
    storageProviderId?: string | null,
  ) => string | null;
  status: string;
}

export interface UseWebClipperDialogSubmitReturn {
  handleDialogOpenChange: (nextOpen: boolean) => void;
  handleClip: () => Promise<void>;
  handleKeyDown: (e: React.KeyboardEvent) => void;
  isSubmitting: boolean;
  isBusy: boolean;
}

export function useWebClipperDialogSubmit(
  options: UseWebClipperDialogSubmitOptions,
): UseWebClipperDialogSubmitReturn {
  const {
    open,
    initialUrl,
    onOpenChange,
    onClipped,
    setUrl,
    resetDialogState,
    clippedContent,
    hasFreshContent,
    getTiptapContent,
    status,
  } = options;

  const { t } = useTranslation();
  const { toast } = useToast();
  const navigate = useNavigate();
  const [isSubmitting, setIsSubmitting] = useState(false);
  const isSubmittingRef = useRef(false);
  const submitGenerationRef = useRef(0);
  const appliedInitialUrlRef = useRef(false);

  useEffect(() => {
    if (!open) {
      appliedInitialUrlRef.current = false;
    }
  }, [open]);

  useEffect(() => {
    if (open && initialUrl?.trim() && !appliedInitialUrlRef.current) {
      appliedInitialUrlRef.current = true;
      setUrl(initialUrl.trim());
    }
  }, [open, initialUrl, setUrl]);

  useEffect(() => {
    if (!open) {
      submitGenerationRef.current += 1;
      resetDialogState();
    }
  }, [open, resetDialogState]);

  const handleDialogOpenChange = useCallback(
    (nextOpen: boolean) => {
      if (!nextOpen) {
        submitGenerationRef.current += 1;
      }
      onOpenChange(nextOpen);
    },
    [onOpenChange],
  );

  const handleClip = useCallback(async () => {
    if (!clippedContent || !hasFreshContent || isSubmittingRef.current) return;

    const submitGeneration = submitGenerationRef.current;
    isSubmittingRef.current = true;
    setIsSubmitting(true);
    let committedThumbnail: string | undefined;
    let committedObjectId: string | undefined;
    let committedProvider: string | undefined;
    let commitAttemptedAndFailed = false;
    // `onClipped` を呼んだら true。`onClipped` の内側でページ作成失敗時の
    // ロールバックは呼び出し先（`handleWebClipped`）が担当しているため、
    // フックの finally で二重 DELETE しないよう判定に使う。
    //
    // Becomes true once we hand off to `onClipped`. The callee
    // (`handleWebClipped`) owns rollback in that path, so we use this flag
    // in finally to avoid issuing a duplicate DELETE.
    let commitHandedOff = false;

    try {
      if (clippedContent.thumbnailUrl) {
        try {
          const baseUrl = getThumbnailApiBaseUrl();
          if (!baseUrl) {
            commitAttemptedAndFailed = true;
          } else {
            const result = await commitThumbnailFromUrl(clippedContent.thumbnailUrl, {
              baseUrl,
              title: clippedContent.title,
            });
            committedThumbnail = result.imageUrl;
            committedObjectId = result.objectId;
            committedProvider = result.provider;
          }
        } catch (err) {
          if (submitGeneration !== submitGenerationRef.current) return;
          if (isAuthRedirectError(err)) {
            toast({
              title: t("editor.webClipper.loginRequired"),
              description: t("editor.webClipper.loginRequiredDescription"),
              variant: "destructive",
            });
            commitAttemptedAndFailed = true;
          } else if (isQuotaExceededError(err)) {
            // 容量超過時はアップグレード誘導 UI を出し、ページ作成自体は中止する。
            // 失敗しているのにテキストだけ取り込むと「サムネイル無しの不完全なページ」が
            // 静かに作られて気付きにくいため、ここでは早期 return して操作を止める。
            //
            // On quota-exceed we surface an upgrade prompt and abort the entire
            // submit. Silently creating a thumbnail-less page would hide the
            // problem from the user, so make the failure explicit.
            toast({
              title: t("editor.webClipper.quotaExceeded"),
              description: t("editor.webClipper.quotaExceededDescription"),
              variant: "destructive",
              action: (
                <ToastAction
                  altText={t("editor.webClipper.upgradeCta")}
                  onClick={() => navigate("/pricing")}
                >
                  {t("editor.webClipper.upgradeCta")}
                </ToastAction>
              ),
            });
            return;
          } else {
            console.error("Failed to commit thumbnail:", err);
            toast({
              title: t("editor.webClipper.thumbnailSaveFailed"),
              description: t("editor.webClipper.thumbnailSaveFailedDescription"),
              variant: "destructive",
            });
            commitAttemptedAndFailed = true;
          }
        }
      }

      let thumbnailForContent = clippedContent.thumbnailUrl;
      if (committedThumbnail) {
        thumbnailForContent = committedThumbnail;
      } else if (commitAttemptedAndFailed) {
        thumbnailForContent = null;
      }
      if (submitGeneration !== submitGenerationRef.current) return;
      const tiptapContent = getTiptapContent(thumbnailForContent, committedProvider);
      if (tiptapContent) {
        // `onClipped` (= ページ作成 + 遷移) は非同期。完了するまで dialog を閉じず、
        // `isSubmitting` も保持する。失敗時は呼び出し先 (handleWebClipped) が toast
        // とロールバックを担当しているので、ここでは dialog を開いたままにして
        // ユーザーがリトライ・キャンセルを選べる状態に戻すだけ。
        //
        // `onClipped` (page create + navigate) is async. Await it before
        // closing the dialog and keep `isSubmitting` true throughout so the UI
        // doesn't dismiss before the page actually exists. On failure the
        // callee already shows a toast and rolls back the committed thumbnail;
        // we simply leave the dialog open so the user can retry or cancel.
        commitHandedOff = true;
        try {
          await onClipped(
            clippedContent.title,
            tiptapContent,
            clippedContent.sourceUrl,
            committedThumbnail ?? undefined,
            committedObjectId ?? undefined,
          );
        } catch {
          if (submitGeneration !== submitGenerationRef.current) return;
          return;
        }
        if (submitGeneration !== submitGenerationRef.current) return;
        handleDialogOpenChange(false);
      }
    } finally {
      // `onClipped` まで到達せずに早期 return（ダイアログ再オープンによる
      // submitGeneration 変更や、空の `tiptapContent` など）した場合、コミット
      // 済みのサムネイルがどのページからも参照されない状態でストレージ枠を
      // 圧迫する。`onClipped` まで届いたケースは呼び出し先がロールバック責務を
      // 持つので二重 DELETE を避けるため `commitHandedOff` を見て分岐する。
      //
      // If we exited before reaching `onClipped` (e.g. dialog re-open changed
      // submitGeneration, or `tiptapContent` came back null), the already-
      // committed thumbnail has nothing referencing it and would burn quota.
      // The `onClipped` path is owned by the callee for rollback, so we gate
      // on `commitHandedOff` to avoid a duplicate DELETE.
      if (committedObjectId && !commitHandedOff) {
        const baseUrl = getThumbnailApiBaseUrl();
        if (baseUrl) {
          // ベストエフォート、await しても throw しない (deleteCommittedThumbnail 内部で吸収)
          // Best-effort; deleteCommittedThumbnail swallows its own errors.
          await deleteCommittedThumbnail(committedObjectId, { baseUrl });
        }
      }
      isSubmittingRef.current = false;
      setIsSubmitting(false);
    }
  }, [
    clippedContent,
    hasFreshContent,
    getTiptapContent,
    onClipped,
    handleDialogOpenChange,
    navigate,
    toast,
    t,
  ]);

  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      if (e.key === "Enter" && hasFreshContent && !isSubmitting) {
        e.preventDefault();
        handleClip();
      }
    },
    [hasFreshContent, isSubmitting, handleClip],
  );

  const isProcessing = status === "fetching" || status === "extracting";
  const isBusy = isProcessing || isSubmitting;

  return {
    handleDialogOpenChange,
    handleClip,
    handleKeyDown,
    isSubmitting,
    isBusy,
  };
}
