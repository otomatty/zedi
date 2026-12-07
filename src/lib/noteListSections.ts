import type { NoteSummary } from "@/types/note";
import { isNotePinned } from "@/lib/notePinnedStorage";

export const RECENT_SECTION_COUNT = 3;

export const SWITCHER_RECENT_COUNT = 5;

/** 実行時に API が null を返し得る。 */
export function resolveNoteDisplayTitle(
  title: string | null | undefined,
  untitledLabel: string,
): string {
  const trimmed = (title ?? "").trim();
  return trimmed.length > 0 ? trimmed : untitledLabel;
}

export type NoteListSort = "updated" | "title";

export interface NoteListSections {
  pinned: NoteSummary[];
  recent: NoteSummary[];
  all: NoteSummary[];
}

export function filterLiveNotes(notes: NoteSummary[]): NoteSummary[] {
  return notes.filter((note) => !note.isDeleted);
}

export function filterNotesByTitle(notes: NoteSummary[], query: string): NoteSummary[] {
  const q = query.trim().toLowerCase();
  if (!q) return notes;
  return notes.filter((note) => (note.title || "").toLowerCase().includes(q));
}

export function sortNotes(notes: NoteSummary[], sort: NoteListSort): NoteSummary[] {
  const copy = [...notes];
  if (sort === "title") {
    copy.sort((a, b) =>
      (a.title || "").localeCompare(b.title || "", undefined, { sensitivity: "base" }),
    );
    return copy;
  }
  copy.sort((a, b) => b.updatedAt - a.updatedAt);
  return copy;
}

/** 既定ノートを先頭に、ユーザーピンを重複除去して続ける。 */
export function buildPinnedIdOrder(
  defaultNoteId: string | null,
  userPinnedIds: string[],
): string[] {
  const ordered: string[] = [];
  if (defaultNoteId) ordered.push(defaultNoteId);
  for (const id of userPinnedIds) {
    if (!ordered.includes(id)) ordered.push(id);
  }
  return ordered;
}

export function resolvePinnedNotes(
  notesById: Map<string, NoteSummary>,
  pinnedIdOrder: string[],
): NoteSummary[] {
  const result: NoteSummary[] = [];
  for (const id of pinnedIdOrder) {
    const note = notesById.get(id);
    if (note) result.push(note);
  }
  return result;
}

export function buildNoteListSections(
  notes: NoteSummary[],
  userPinnedIds: string[],
  defaultNoteId: string | null,
  options?: { recentCount?: number },
): NoteListSections {
  const recentCount = options?.recentCount ?? RECENT_SECTION_COUNT;
  const live = filterLiveNotes(notes);
  const byId = new Map(live.map((note) => [note.id, note]));

  const pinned = resolvePinnedNotes(byId, buildPinnedIdOrder(defaultNoteId, userPinnedIds));
  const pinnedSet = new Set(pinned.map((n) => n.id));

  const restByUpdated = live
    .filter((note) => !pinnedSet.has(note.id))
    .sort((a, b) => b.updatedAt - a.updatedAt);

  const recent = restByUpdated.slice(0, recentCount);
  const recentSet = new Set(recent.map((n) => n.id));

  const all = restByUpdated.filter((note) => !recentSet.has(note.id));

  return { pinned, recent, all };
}

export function buildSwitcherNotes(
  notes: NoteSummary[],
  userPinnedIds: string[],
  defaultNoteId: string | null,
  options?: { recentCount?: number },
): NoteSummary[] {
  const recentCount = options?.recentCount ?? SWITCHER_RECENT_COUNT;
  const { pinned, recent } = buildNoteListSections(notes, userPinnedIds, defaultNoteId, {
    recentCount,
  });
  return [...pinned, ...recent];
}

export { isNotePinned };
