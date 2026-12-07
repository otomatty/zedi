import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { SelectedTags } from "@/types/tagFilter";
import { parseTagsParam, serializeTagsParam } from "@/lib/noteTagFilterBar/urlTagsCodec";

/** URL を唯一の状態源にするため、選択中タグは localStorage に複製しない。書き込みは `replace: true` で履歴を汚さない。 */
export function useURLTagFilter(): {
  selected: SelectedTags;
  setSelected: (next: SelectedTags) => void;
  clear: () => void;
} {
  const [searchParams, setSearchParams] = useSearchParams();
  const raw = searchParams.get("tags");

  const selected = useMemo<SelectedTags>(() => parseTagsParam(raw), [raw]);

  const setSelected = useCallback(
    (next: SelectedTags) => {
      setSearchParams(
        (prev) => {
          const updated = new URLSearchParams(prev);
          const serialized = serializeTagsParam(next);
          if (serialized === null) {
            updated.delete("tags");
          } else {
            updated.set("tags", serialized);
          }
          return updated;
        },
        { replace: true },
      );
    },
    [setSearchParams],
  );

  const clear = useCallback(() => {
    setSelected({ kind: "none-selected" });
  }, [setSelected]);

  return { selected, setSelected, clear };
}
