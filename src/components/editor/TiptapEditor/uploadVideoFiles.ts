import type { Editor } from "@tiptap/core";
import { ALLOWED_VIDEO_MIME, MediaUploadError, uploadMediaFile } from "@/lib/media/uploadMediaFile";

export function describeVideoUploadError(error: unknown): string {
  if (error instanceof MediaUploadError && error.code === "unsupportedType") {
    return "対応していない動画形式です";
  }
  if (error instanceof MediaUploadError && error.code === "tooLarge") {
    return "ファイルサイズが 50MB を超えています";
  }
  return "動画のアップロードに失敗しました";
}

/** WebM 変換なしで /api/media（デフォルトストレージ）へ順次アップロードする。 */
export async function uploadVideoFilesAndInsert(
  editor: Editor,
  files: File[],
  onError: (description: string) => void,
): Promise<void> {
  for (const file of files) {
    try {
      const { src } = await uploadMediaFile(file, { allowedMime: ALLOWED_VIDEO_MIME });
      // アップロード中にページ遷移などでエディタが破棄された場合、破棄済みインスタンスへ
      // のコマンド実行や不要なエラートーストを避けるため早期リターンする。
      // If the editor was destroyed mid-upload, bail out before touching the
      // stale instance or surfacing a now-irrelevant error toast.
      if (editor.isDestroyed) return;
      const alt = file.name.replace(/\.[^./\\]+$/u, "");
      editor.chain().focus().setVideo({ src, alt }).run();
    } catch (error) {
      if (editor.isDestroyed) return;
      onError(describeVideoUploadError(error));
    }
  }
}
