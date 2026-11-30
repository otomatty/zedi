import * as Y from "yjs";

interface PageIndex {
  links: { key: string; title: string }[];
  tags: { key: string; tag: string }[];
  thumbnailUrl: string | null;
}

/** Normalizes titles and tags for same-note lookup. / 同じノート内で照合するタイトルとタグを正規化する。 */
export const normalizePageKey = (value: string): string => value.trim().toLowerCase();

function safeThumbnail(src: unknown): string | null {
  if (typeof src !== "string") return null;
  if (/^https:\/\//i.test(src) && URL.canParse(src)) return src;
  // Browsers treat backslashes as slashes and remove tabs and newlines from URLs.
  // ブラウザーはバックスラッシュをスラッシュとして扱い、タブと改行を取り除く。
  return src.startsWith("/") && !src.startsWith("//") && !/[\\\t\r\n]/.test(src) ? src : null;
}

/** Extracts the first occurrence of each link and tag, and the first image. / リンク・タグの初出と最初の画像を取り出す。 */
export function extractPageIndex(doc: Y.Doc): PageIndex {
  const links = new Map<string, string>();
  const tags = new Map<string, string>();
  let thumbnailUrl: string | null = null;
  let foundImage = false;

  function addTag(text: string): void {
    const tag = text.trim().replace(/^#/, "").trim();
    const key = normalizePageKey(tag);
    if (key && !tags.has(key)) tags.set(key, tag);
  }

  function visit(node: Y.XmlElement | Y.XmlText | Y.XmlHook): void {
    if (node instanceof Y.XmlText) {
      let markedText = "";
      for (const delta of node.toDelta()) {
        if (delta.attributes?.tag == null || typeof delta.insert !== "string") {
          addTag(markedText);
          markedText = "";
          continue;
        }
        // Another mark can split one tag across consecutive deltas.
        // 別のマークによって 1 つのタグが複数のデルタに分かれることがある。
        if (delta.insert.trimStart().startsWith("#")) {
          addTag(markedText);
          markedText = "";
        }
        markedText += delta.insert;
      }
      addTag(markedText);
      return;
    }
    if (!(node instanceof Y.XmlElement)) return;
    if (node.nodeName === "wikiLink") {
      const title = node.getAttribute("title");
      if (typeof title === "string") {
        const key = normalizePageKey(title);
        if (key && !links.has(key)) links.set(key, title.trim());
      }
    }
    if (node.nodeName === "image" && !foundImage) {
      foundImage = true;
      thumbnailUrl = safeThumbnail(node.getAttribute("src"));
    }
    node.toArray().forEach(visit);
  }

  doc.getXmlFragment("default").toArray().forEach(visit);
  return {
    links: Array.from(links, ([key, title]) => ({ key, title })),
    tags: Array.from(tags, ([key, tag]) => ({ key, tag })),
    thumbnailUrl,
  };
}
