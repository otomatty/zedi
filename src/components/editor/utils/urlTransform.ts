// --- Gyazo ---

const GYAZO_PERMALINK_PATTERN = /^https?:\/\/gyazo\.com\/([a-f0-9]{32})$/i;

export function gyazoToImageUrl(url: string): string | null {
  const match = url.match(GYAZO_PERMALINK_PATTERN);
  if (!match) return null;
  return `https://i.gyazo.com/${match[1]}.png`;
}

export function isGyazoUrl(url: string): boolean {
  return GYAZO_PERMALINK_PATTERN.test(url);
}

// --- YouTube ---

const YOUTUBE_WATCH_PATTERN =
  /^https?:\/\/(?:www\.)?youtube\.com\/watch\?(?:[^&]+&)*v=([a-zA-Z0-9_-]{11})(?:&[^\s]*)?$/i;
const YOUTUBE_SHORT_PATTERN = /^https?:\/\/youtu\.be\/([a-zA-Z0-9_-]{11})(?:\?[^\s]*)?$/i;
const YOUTUBE_EMBED_PATTERN =
  /^https?:\/\/(?:www\.)?youtube\.com\/embed\/([a-zA-Z0-9_-]{11})(?:\?[^\s]*)?$/i;

export function extractYouTubeVideoId(url: string): string | null {
  for (const pattern of [YOUTUBE_WATCH_PATTERN, YOUTUBE_SHORT_PATTERN, YOUTUBE_EMBED_PATTERN]) {
    const match = url.match(pattern);
    if (match) return match[1];
  }
  return null;
}

export function isYouTubeUrl(url: string): boolean {
  return extractYouTubeVideoId(url) !== null;
}

export function youTubeEmbedUrl(videoId: string): string {
  return `https://www.youtube.com/embed/${videoId}`;
}

// --- General ---

export type UrlTransformResult =
  | { type: "gyazo-image"; imageUrl: string; originalUrl: string }
  | { type: "youtube-embed"; videoId: string; embedUrl: string; originalUrl: string }
  | null;

export function transformUrl(url: string): UrlTransformResult {
  const trimmed = url.trim();

  const gyazoImage = gyazoToImageUrl(trimmed);
  if (gyazoImage) {
    return { type: "gyazo-image", imageUrl: gyazoImage, originalUrl: trimmed };
  }

  const videoId = extractYouTubeVideoId(trimmed);
  if (videoId) {
    return {
      type: "youtube-embed",
      videoId,
      embedUrl: youTubeEmbedUrl(videoId),
      originalUrl: trimmed,
    };
  }

  return null;
}
