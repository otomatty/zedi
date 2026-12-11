import * as Y from "yjs";

interface IndexedLink {
  key: string;
  title: string;
  targetId: string | null;
}

interface PageIndex {
  links: IndexedLink[];
  tags: { key: string; tag: string }[];
  thumbnailUrl: string | null;
}

export const normalizePageKey = (value: string): string => value.trim().toLowerCase();

export const pageIdPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function safeThumbnail(src: unknown): string | null {
  if (typeof src !== "string") return null;
  if (/^https:\/\//i.test(src) && URL.canParse(src)) return src;
  // Browsers treat backslashes as slashes and remove tabs and newlines from URLs.
  // ブラウザーはバックスラッシュをスラッシュとして扱い、タブと改行を取り除く。
  return src.startsWith("/") && !src.startsWith("//") && !/[\\\t\r\n]/.test(src) ? src : null;
}

export function extractPageIndex(doc: Y.Doc): PageIndex {
  const links = new Map<string, IndexedLink>();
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
        if (key) {
          const link = links.get(key);
          const id = node.getAttribute("targetId");
          const targetId =
            typeof id === "string" && pageIdPattern.test(id) ? id.toLowerCase() : null;
          if (!link) links.set(key, { key, title: title.trim(), targetId });
          else link.targetId ??= targetId;
        }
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
    links: [...links.values()],
    tags: Array.from(tags, ([key, tag]) => ({ key, tag })),
    thumbnailUrl,
  };
}
