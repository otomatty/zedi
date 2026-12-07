export const IMAGE_MAX_BYTES = 10 * 1024 * 1024;
export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/gif", "image/webp"] as const;
export const IMAGE_ACCEPT = IMAGE_TYPES.join(",");

export const OFFLINE_IMAGE_MESSAGE =
  "オフラインのため、画像を入れられません。オンラインに戻ってからもう一度お試しください";
export const URL_HELP = "https で始まる画像の URL だけ使えます";
export const URL_NOT_HTTPS = "https で始まる URL を入力してください";
export const URL_LOAD_FAILED = "画像を読み込めませんでした。URL を確かめてください";

const UPLOADED_PATH = /^\/api\/images\/[A-Za-z0-9-]+$/;

// 文書に入れてよい src。貼り付け・共同編集で届いた値にも使うので、javascript:・data:・http:・blob: は通さない。
export function isAllowedImageSrc(src: unknown): src is string {
  if (typeof src !== "string") return false;
  if (UPLOADED_PATH.test(src)) return true;
  return /^https:\/\//i.test(src) && URL.canParse(src) && new URL(src).protocol === "https:";
}

export function formatSize(bytes: number): string {
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) return `${mb.toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
}

export function imageFileError(file: { name: string; type: string; size: number }): string | null {
  if (!(IMAGE_TYPES as readonly string[]).includes(file.type)) {
    return `${file.name} は使えない形式です。PNG・JPEG・GIF・WebP の画像を選んでください`;
  }
  if (file.size === 0) return `${file.name} は空のファイルです。別の画像を選んでください`;
  if (file.size > IMAGE_MAX_BYTES) {
    return `${file.name} は ${formatSize(file.size)} あります。10 MB までの画像を選んでください`;
  }
  return null;
}

export function imageUrlError(raw: string): string | null {
  const value = raw.trim();
  if (!isAllowedImageSrc(value)) return URL_NOT_HTTPS;
  return /^\/api\//.test(value) ? URL_NOT_HTTPS : null;
}
