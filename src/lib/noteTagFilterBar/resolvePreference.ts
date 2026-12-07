import type { SelectedTags } from "@/types/tagFilter";
import { parseTagsParam } from "./urlTagsCodec";

export function resolveShowFilterBar(
  noteDefault: boolean,
  userOverride: boolean | undefined,
): boolean {
  return userOverride ?? noteDefault;
}

/** 優先順位は URL、ノートの `default_filter_tags`、未選択の順。両ソースに同じ正規化(`parseTagsParam`)を適用する。 */
export function resolveInitialSelectedTags(
  urlRaw: string | null | undefined,
  noteDefaultTags: readonly string[] | null | undefined,
): SelectedTags {
  const fromUrl = parseTagsParam(urlRaw);
  if (fromUrl.kind !== "none-selected") return fromUrl;
  if (!noteDefaultTags || noteDefaultTags.length === 0) {
    return { kind: "none-selected" };
  }
  return parseTagsParam(noteDefaultTags.join(","));
}
