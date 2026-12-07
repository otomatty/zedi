/** `untagged-only` は `__none__` トークンで、`tags` との併用は不可。`tags` は小文字キー (`nameLower`) で正規化済み・重複なし。 */
export type SelectedTags =
  | { kind: "none-selected" }
  | { kind: "tags"; tags: string[] }
  | { kind: "untagged-only" };

export interface TagAggregationItem {
  /** 同じ `nameLower` に複数の表記があれば resolved 側の表記を優先する。 */
  name: string;
  /** `name.toLowerCase().trim()`。URL クエリとサーバ照合に使う。 */
  nameLower: string;
  pageCount: number;
  /** 1 件でも `ghost_links` 経由が混ざれば `false`。 */
  resolved: boolean;
}

export interface NoteTagAggregationResponse {
  items: TagAggregationItem[];
}

export const UNTAGGED_FILTER_TOKEN = "__none__" as const;
