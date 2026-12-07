import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useCreatePage } from "@/hooks/pages/usePageQueries";
import { useAddPageToNote } from "@/hooks/notes/useNoteQueries";
import { useToast } from "@zedi/ui";
import { deleteCommittedThumbnail } from "@/lib/thumbnailCommit";
import { getThumbnailApiBaseUrl } from "@/components/editor/TiptapEditor/thumbnailApiHelpers";
import type { Page } from "@/types/page";
import type { FABMenuOption } from "./FABMenu";

export interface UseFloatingActionButtonHandlersOptions {
  createNewPage: () => Promise<void>;
  setIsWebClipperOpen: (open: boolean) => void;
  setIsImageDialogOpen: (open: boolean) => void;
  noteId?: string;
}

export interface UseFloatingActionButtonHandlersResult {
  handleMenuSelect: (option: FABMenuOption) => Promise<void>;
  handleWebClipped: (
    title: string,
    content: string,
    sourceUrl: string,
    thumbnailUrl?: string | null,
    /** /api/thumbnail/commit が返す ID。削除時の GC に使う。 */
    thumbnailObjectId?: string | null,
  ) => Promise<void>;
  handleImageCreated: (
    imageUrl: string,
    extractedText?: string,
    description?: string,
  ) => Promise<void>;
}

export function useFloatingActionButtonHandlers(
  options: UseFloatingActionButtonHandlersOptions,
): UseFloatingActionButtonHandlersResult {
  const { createNewPage, setIsWebClipperOpen, setIsImageDialogOpen, noteId } = options;
  const { t } = useTranslation();
  const navigate = useNavigate();
  const createPageMutation = useCreatePage();
  const addPageToNoteMutation = useAddPageToNote();
  const { toast } = useToast();

  /** ノートへの紐づけに失敗してもページは作成済みなので、デフォルトノート配下へフォールバック遷移する(孤立ページを防ぐ)。 */
  const linkAndNavigate = useCallback(
    async (newPage: Page, navState?: Record<string, unknown>): Promise<void> => {
      if (noteId && noteId !== newPage.noteId) {
        try {
          await addPageToNoteMutation.mutateAsync({ noteId, pageId: newPage.id });
        } catch (error) {
          console.error("Failed to attach page to note:", error);
          toast({
            title: t("common.attachPageToNoteFailed"),
            variant: "destructive",
          });
          navigate(
            `/notes/${newPage.noteId}/${newPage.id}`,
            navState ? { state: navState } : undefined,
          );
          return;
        }
        navigate(`/notes/${noteId}/${newPage.id}`, navState ? { state: navState } : undefined);
        return;
      }
      navigate(
        `/notes/${newPage.noteId}/${newPage.id}`,
        navState ? { state: navState } : undefined,
      );
    },
    [addPageToNoteMutation, navigate, noteId, toast, t],
  );

  const handleMenuSelect = useCallback(
    async (option: FABMenuOption) => {
      switch (option) {
        case "blank":
          await createNewPage();
          break;
        case "url":
          setIsWebClipperOpen(true);
          break;
        case "image":
          setIsImageDialogOpen(true);
          break;
        case "template":
          toast({
            title: t("common.comingSoon"),
            description: t("common.templateComingSoon"),
          });
          break;
        case "voice":
          toast({
            title: t("common.comingSoon"),
            description: t("common.voiceComingSoon"),
          });
          break;
      }
    },
    [createNewPage, setIsWebClipperOpen, setIsImageDialogOpen, toast, t],
  );

  const handleWebClipped = useCallback(
    async (
      title: string,
      content: string,
      sourceUrl: string,
      thumbnailUrl?: string | null,
      thumbnailObjectId?: string | null,
    ) => {
      let newPage: Awaited<ReturnType<typeof createPageMutation.mutateAsync>>;
      try {
        newPage = await createPageMutation.mutateAsync({
          title,
          content,
          sourceUrl,
          thumbnailUrl,
          thumbnailObjectId,
        });
      } catch (error) {
        // ページ作成が失敗すると、直前にコミット済みのサムネイルを参照する行が
        // どこにも残らず、永久にユーザーのストレージ枠を圧迫する。ベストエフォート
        // で `DELETE /api/thumbnail/serve/:id` を叩いてオーファンを回収してから、
        // 呼び出し元（submit hook）に失敗を伝播させる。submit hook 側はダイアログを
        // 開いたままにしてリトライを許可する。
        //
        // If page creation fails after a thumbnail commit, the committed
        // thumbnail row would otherwise be unreferenced and silently keep
        // counting against the user's storage quota forever. Best-effort
        // delete to roll it back, then rethrow so the submit hook can keep
        // the dialog open and let the user retry.
        if (thumbnailObjectId) {
          const baseUrl = getThumbnailApiBaseUrl();
          if (baseUrl) {
            await deleteCommittedThumbnail(thumbnailObjectId, { baseUrl });
          }
        }
        console.error("Failed to create page from URL:", error);
        toast({
          title: t("common.createPageFailed"),
          variant: "destructive",
        });
        throw error;
      }
      await linkAndNavigate(newPage, { initialContent: content });
    },
    [createPageMutation, linkAndNavigate, toast, t],
  );

  const handleImageCreated = useCallback(
    async (imageUrl: string, extractedText?: string, description?: string) => {
      try {
        const imageBlock = {
          type: "doc",
          content: [
            {
              type: "image",
              attrs: {
                src: imageUrl,
                alt: description || t("editor.uploadedImageAlt"),
              },
            },
            {
              type: "paragraph",
              content: extractedText ? [{ type: "text", text: extractedText }] : [],
            },
          ],
        };
        const content = JSON.stringify(imageBlock);
        const newPage = await createPageMutation.mutateAsync({
          title: "",
          content,
        });
        await linkAndNavigate(newPage);
      } catch (error) {
        console.error("Failed to create page from image:", error);
        toast({
          title: t("common.createPageFailed"),
          variant: "destructive",
        });
      }
    },
    [createPageMutation, linkAndNavigate, toast, t],
  );

  return {
    handleMenuSelect,
    handleWebClipped,
    handleImageCreated,
  };
}
