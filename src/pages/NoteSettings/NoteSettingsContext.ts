import { createContext, useContext } from "react";
import type { Note, NoteAccess, NoteAccessRole } from "@/types/note";

export interface NoteSettingsContextValue {
  note: Note;
  access: NoteAccess;
  role: NoteAccessRole;
  /**
   * Local source の owner のみ true。editor / viewer は false。
   */
  canManage: boolean;
  /**
   * `role === "editor"` かつ source=local のとき true。メンバー / リンク / ドメインを read-only で閲覧できる。
   */
  canViewAsEditor: boolean;
}

export const NoteSettingsContext = createContext<NoteSettingsContextValue | null>(null);

export function useNoteSettingsContext(): NoteSettingsContextValue {
  const ctx = useContext(NoteSettingsContext);
  if (!ctx) {
    throw new Error(
      "useNoteSettingsContext must be used inside <NoteSettingsLayout> (route /notes/:noteId/settings/*).",
    );
  }
  return ctx;
}
