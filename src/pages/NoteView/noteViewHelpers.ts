export type { NotePageSummary } from "@/hooks/notes/useNoteQueries";

export function getNoteViewPermissions(
  access:
    | {
        canView?: boolean;
        canEdit?: boolean;
        canManageMembers?: boolean;
      }
    | undefined,
  noteSource: string,
): { canView: boolean; canEdit: boolean; canManageMembers: boolean } {
  const canView = Boolean(access?.canView);
  const canEdit = Boolean(access?.canEdit && noteSource === "local");
  const canManageMembers = Boolean(access?.canManageMembers && noteSource === "local");
  return { canView, canEdit, canManageMembers };
}
