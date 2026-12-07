export interface ClippedContent {
  title: string;
  content: string; // HTML形式 / HTML
  textContent: string; // プレーンテキスト / plain text
  excerpt: string; // 要約 / excerpt
  byline: string | null; // 著者 / author
  siteName: string | null; // サイト名 / site name
  thumbnailUrl: string | null;
  sourceUrl: string;
}

export interface OGPData {
  title: string | null;
  description: string | null;
  image: string | null;
  siteName: string | null;
}

export type FetchHtmlFn = (url: string) => Promise<string>;
