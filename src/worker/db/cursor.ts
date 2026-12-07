/** `(updated_at DESC, id DESC)` の並びでのキーセット位置。 */
export interface PageCursor {
  updatedAt: number;
  id: string;
}

const toBase64Url = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes))
    .replaceAll("+", "-")
    .replaceAll("/", "_")
    .replace(/=+$/, "");

export function encodeCursor(cursor: PageCursor): string {
  return toBase64Url(new TextEncoder().encode(JSON.stringify(cursor)));
}

export function decodeCursor(raw: string): PageCursor | null {
  if (!/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  try {
    const binary = atob(raw.replaceAll("-", "+").replaceAll("_", "/"));
    const value: unknown = JSON.parse(
      new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))),
    );
    if (typeof value !== "object" || value === null) return null;
    const { updatedAt, id } = value as Record<string, unknown>;
    if (
      typeof updatedAt !== "number" ||
      !Number.isFinite(updatedAt) ||
      typeof id !== "string" ||
      id === ""
    ) {
      return null;
    }
    return { updatedAt, id };
  } catch {
    return null;
  }
}
