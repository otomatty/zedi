/**
 * サーバ側 `NoteEvent`（noteEventBroadcaster.ts）と同じ shape。server コードは import せず独立に宣言する。
 * `page` は preview / thumbnail を常に含む（SSE は include 選択をサポートしない）。
 */
import type { NotePageWindowItem } from "./types";

/** `ready` は接続直後のハロー。ほかはサーバ側の DB ミューテーション後に publish される。 */
export const NOTE_EVENT_NAMES = [
  "ready",
  "page.added",
  "page.updated",
  "page.deleted",
  "note.permission_changed",
] as const;

export type NoteEventName = (typeof NOTE_EVENT_NAMES)[number];

/** 再接続時の取りこぼしを補修するため、フロントは invalidate のトリガとして使う。 */
export interface NoteReadyEventData {
  note_id: string;
}

/** `page` は `NotePageWindowItem` と同形で、`useInfiniteNotePages` のキャッシュへ直接挿入できる。 */
export interface NotePageEventData {
  note_id: string;
  page: NotePageWindowItem;
}

export interface NotePageDeletedEventData {
  note_id: string;
  page_id: string;
}

/** visibility / edit_permission / member / domain rule の変更を示すセンチネル。クライアントは details / window / members を invalidate する。 */
export interface NotePermissionChangedEventData {
  note_id: string;
}

export type NoteEvent =
  | { type: "page.added"; note_id: string; page: NotePageWindowItem }
  | { type: "page.updated"; note_id: string; page: NotePageWindowItem }
  | { type: "page.deleted"; note_id: string; page_id: string }
  | { type: "note.permission_changed"; note_id: string };
