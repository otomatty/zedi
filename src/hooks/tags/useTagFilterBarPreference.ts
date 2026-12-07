import { useCallback, useState } from "react";
import { useNote } from "@/hooks/notes/useNoteQueries";
import {
  getShowTagFilterBarOverride,
  setShowTagFilterBarOverride,
} from "@/lib/noteTagFilterBar/preferenceStorage";
import { resolveShowFilterBar } from "@/lib/noteTagFilterBar/resolvePreference";

/** ノートの DB 既定より localStorage の上書きを優先する。`setOverride(undefined)` で上書きを消してノート既定に戻る。 */
export function useTagFilterBarPreference(noteId: string): {
  enabled: boolean;
  noteDefault: boolean;
  /** `undefined` は未設定。 */
  userOverride: boolean | undefined;
  setOverride: (value: boolean | undefined) => void;
} {
  const { note } = useNote(noteId, { allowRemote: true });
  const noteDefault = note?.showTagFilterBar ?? false;

  const [state, setState] = useState((): { noteId: string; override: boolean | undefined } => ({
    noteId,
    override: getShowTagFilterBarOverride(noteId),
  }));

  // ノートが切り替わった描画で読み直し、同じ noteId の再描画では state を保つ。
  // Re-read during the render that switches notes; keep state for the same noteId.
  const userOverride =
    state.noteId === noteId ? state.override : getShowTagFilterBarOverride(noteId);
  if (state.noteId !== noteId) {
    setState({ noteId, override: userOverride });
  }

  const setOverride = useCallback(
    (value: boolean | undefined): void => {
      setShowTagFilterBarOverride(noteId, value);
      setState({ noteId, override: value });
    },
    [noteId],
  );

  return {
    enabled: resolveShowFilterBar(noteDefault, userOverride),
    noteDefault,
    userOverride,
    setOverride,
  };
}
