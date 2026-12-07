import type { NoteFilterPreference, NoteFilterPreferencesMap } from "@/types/noteFilterPreferences";

/**
 * 保存形は `{ [noteId]: { showTagFilterBar?: boolean } }` の JSON。
 * 選択中タグは URL を唯一の真実のソースとするため、ここでは保存しない。
 */

export const NOTE_FILTER_PREFERENCES_STORAGE_KEY = "zedi-note-filter-preferences";

export function loadNoteFilterPreferences(): NoteFilterPreferencesMap {
  try {
    const stored = readStorage(NOTE_FILTER_PREFERENCES_STORAGE_KEY);
    if (!stored) return {};
    const parsed = JSON.parse(stored) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return {};

    const out: NoteFilterPreferencesMap = {};
    for (const [noteId, value] of Object.entries(parsed as Record<string, unknown>)) {
      if (!noteId) continue;
      if (!value || typeof value !== "object") continue;
      const candidate = value as { showTagFilterBar?: unknown };
      const sanitized: NoteFilterPreference = {};
      if (typeof candidate.showTagFilterBar === "boolean") {
        sanitized.showTagFilterBar = candidate.showTagFilterBar;
      }
      if (Object.keys(sanitized).length > 0) out[noteId] = sanitized;
    }
    return out;
  } catch {
    return {};
  }
}

export function saveNoteFilterPreferences(prefs: NoteFilterPreferencesMap): void {
  try {
    const compacted: NoteFilterPreferencesMap = {};
    for (const [noteId, value] of Object.entries(prefs)) {
      if (!value) continue;
      const sanitized: NoteFilterPreference = {};
      if (typeof value.showTagFilterBar === "boolean") {
        sanitized.showTagFilterBar = value.showTagFilterBar;
      }
      if (Object.keys(sanitized).length > 0) compacted[noteId] = sanitized;
    }
    writeStorage(NOTE_FILTER_PREFERENCES_STORAGE_KEY, JSON.stringify(compacted));
  } catch (error) {
    console.error("Failed to save note filter preferences:", error);
  }
}

export function setShowTagFilterBarOverride(
  noteId: string,
  value: boolean | undefined,
): NoteFilterPreferencesMap {
  if (!noteId) return loadNoteFilterPreferences();
  const current = loadNoteFilterPreferences();
  const next: NoteFilterPreferencesMap = { ...current };
  if (value === undefined) {
    const existing = next[noteId];
    if (existing) {
      const { showTagFilterBar: _omit, ...rest } = existing;
      void _omit;
      if (Object.keys(rest).length === 0) {
        const { [noteId]: _removed, ...remaining } = next;
        void _removed;
        saveNoteFilterPreferences(remaining);
        return remaining;
      }
      next[noteId] = rest;
    }
  } else {
    next[noteId] = { ...next[noteId], showTagFilterBar: value };
  }
  saveNoteFilterPreferences(next);
  return next;
}

export function getShowTagFilterBarOverride(noteId: string): boolean | undefined {
  if (!noteId) return undefined;
  const map = loadNoteFilterPreferences();
  return map[noteId]?.showTagFilterBar;
}

function readStorage(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  return localStorage.getItem(key);
}

function writeStorage(key: string, value: string): void {
  if (typeof localStorage === "undefined") return;
  localStorage.setItem(key, value);
}
