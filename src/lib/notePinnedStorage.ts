export const NOTE_PINNED_STORAGE_KEY = "zedi-note-pinned-ids";

/** 同一タブへの通知用。`storage` イベントは別タブにしか飛ばない。 */
export const NOTE_PINNED_CHANGED_EVENT = "zedi-note-pinned-changed";

/** ユーザーがピンできる上限(既定ノートは別枠で常に表示)。 */
export const MAX_PINNED_NOTES = 5;

/** 配列順はピンした順(新しいものが後ろ)。 */
export function readPinnedNoteIds(): string[] {
  try {
    const raw = localStorage.getItem(NOTE_PINNED_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is string => typeof id === "string");
  } catch {
    return [];
  }
}

/** quota 超過時は握りつぶす。 */
export function writePinnedNoteIds(ids: string[]): void {
  try {
    localStorage.setItem(NOTE_PINNED_STORAGE_KEY, JSON.stringify(ids.slice(0, MAX_PINNED_NOTES)));
  } catch {
    // ignore
  }
}

export function stripDefaultNoteFromPinnedIds(
  pinnedIds: string[],
  defaultNoteId: string | null,
): string[] {
  if (!defaultNoteId) return pinnedIds;
  return pinnedIds.filter((id) => id !== defaultNoteId);
}

export function togglePinnedNoteId(noteId: string, current: string[]): string[] {
  const index = current.indexOf(noteId);
  if (index >= 0) {
    return current.filter((id) => id !== noteId);
  }
  if (current.length >= MAX_PINNED_NOTES) {
    return [...current.slice(1), noteId];
  }
  return [...current, noteId];
}

export function isNotePinned(noteId: string, pinnedIds: string[]): boolean {
  return pinnedIds.includes(noteId);
}
