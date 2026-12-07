/**
 * 旧 API の `ALLOWED_UPLOAD_TYPES` と同じ値。緩いとサーバーが弾いた生の HTTP 415 文字列が
 * ユーザーに見えてしまうため、送信前に検証する。
 */
export const ALLOWED_IMAGE_MIME = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "image/avif",
  "image/apng",
  "image/bmp",
  "image/x-ms-bmp",
]);
export const ALLOWED_VIDEO_MIME = new Set(["video/webm", "video/mp4"]);
export const MAX_UPLOAD_SIZE_BYTES = 50 * 1024 * 1024;

/** `code` は i18n キー `editor.media.errors.*` に対応する。サーバー由来の訳済み `message` があればそれを優先表示する。 */
export type MediaUploadErrorCode = "unsupportedType" | "tooLarge" | "uploadFailed";

export class MediaUploadError extends Error {
  readonly code: MediaUploadErrorCode;
  constructor(code: MediaUploadErrorCode, message = "") {
    super(message);
    this.name = "MediaUploadError";
    this.code = code;
  }
}

/**
 * `VITE_API_BASE_URL` で API を別オリジンにした構成でも `/api/media/*` が正しい宛先へ向くよう解決する。
 * フロントエンド = API のときは空文字(相対 URL)。
 */
export function resolveApiBaseUrl(): string {
  const base = (import.meta.env.VITE_API_BASE_URL as string | undefined) ?? "";
  return base.replace(/\/$/, "");
}

/** 抽出できなければ空文字を返し、呼び出し側が i18n の既定文言にフォールバックする。 */
async function extractServerErrorMessage(response: Response): Promise<string> {
  try {
    const data = (await response.json()) as {
      ok?: boolean;
      error?: { message?: string };
      message?: string;
    } | null;
    return data?.error?.message ?? data?.message ?? "";
  } catch {
    return "";
  }
}

interface UploadMediaFileOptions {
  apiBaseUrl?: string;
  allowedMime?: Set<string>;
}

export async function uploadMediaFile(
  file: File,
  opts: UploadMediaFileOptions = {},
): Promise<{ src: string; mediaId: string }> {
  const allowedMime = opts.allowedMime ?? new Set([...ALLOWED_IMAGE_MIME, ...ALLOWED_VIDEO_MIME]);
  if (!allowedMime.has(file.type.toLowerCase())) {
    throw new MediaUploadError("unsupportedType");
  }
  if (file.size > MAX_UPLOAD_SIZE_BYTES) {
    throw new MediaUploadError("tooLarge");
  }

  const apiBaseUrl = opts.apiBaseUrl ?? resolveApiBaseUrl();

  const presign = await fetch(`${apiBaseUrl}/api/media/upload`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      file_name: file.name,
      content_type: file.type,
      file_size: file.size,
    }),
  });
  if (!presign.ok) {
    throw new MediaUploadError("uploadFailed", await extractServerErrorMessage(presign));
  }
  const { upload_url, media_id, s3_key } = (await presign.json()) as {
    upload_url: string;
    media_id: string;
    s3_key: string;
  };

  const put = await fetch(upload_url, {
    method: "PUT",
    body: file,
    headers: { "Content-Type": file.type },
  });
  if (!put.ok) {
    throw new MediaUploadError("uploadFailed");
  }

  const confirm = await fetch(`${apiBaseUrl}/api/media/confirm`, {
    method: "POST",
    credentials: "include",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      media_id,
      s3_key,
      file_name: file.name,
      content_type: file.type,
      file_size: file.size,
    }),
  });
  if (!confirm.ok) {
    throw new MediaUploadError("uploadFailed", await extractServerErrorMessage(confirm));
  }

  return { src: `${apiBaseUrl}/api/media/${media_id}`, mediaId: media_id };
}
