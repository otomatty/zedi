import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@zedi/ui";
import { useUpdateNote } from "@/hooks/notes/useNoteQueries";
import type { Note, NoteEditPermission, NoteVisibility } from "@/types/note";
import {
  shouldConfirmDefaultNotePublicSave,
  shouldConfirmPublicAnyLoggedInSave,
} from "@/lib/noteSharingRisk";

type UseNoteSettingsSaveWithPublicConfirmArgs = {
  noteId: string | undefined;
  note: Note | null | undefined;
  title: string;
  visibility: NoteVisibility;
  editPermission: NoteEditPermission;
};

/** 警告が 2 つ該当するときは、既定ノート警告 → 確定後に協業警告 → 保存の順で直列に出す。 */
export function useNoteSettingsSaveWithPublicConfirm({
  noteId,
  note,
  title,
  visibility,
  editPermission,
}: UseNoteSettingsSaveWithPublicConfirmArgs) {
  const { t } = useTranslation();
  const { toast } = useToast();
  const updateNoteMutation = useUpdateNote();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [defaultNoteWarningOpen, setDefaultNoteWarningOpen] = useState(false);

  const performSaveNote = useCallback(async () => {
    if (!noteId) return;
    try {
      await updateNoteMutation.mutateAsync({
        noteId,
        updates: { title: title.trim(), visibility, editPermission },
      });
      toast({ title: t("notes.noteUpdated") });
    } catch (error) {
      console.error("Failed to update note:", error);
      toast({ title: t("notes.noteUpdateFailed"), variant: "destructive" });
    }
  }, [noteId, title, visibility, editPermission, updateNoteMutation, toast, t]);

  const proceedAfterDefaultNoteWarning = useCallback(
    (currentNote: Note) => {
      if (
        shouldConfirmPublicAnyLoggedInSave(
          visibility,
          editPermission,
          currentNote.visibility,
          currentNote.editPermission,
        )
      ) {
        setConfirmOpen(true);
        return;
      }
      void performSaveNote();
    },
    [visibility, editPermission, performSaveNote],
  );

  const handleSaveNote = useCallback(() => {
    if (!noteId || !note) return;
    if (!title.trim()) {
      toast({
        title: t("notes.titleRequired"),
        variant: "destructive",
      });
      return;
    }
    if (shouldConfirmDefaultNotePublicSave(note.isDefault, visibility, note.visibility)) {
      setDefaultNoteWarningOpen(true);
      return;
    }
    proceedAfterDefaultNoteWarning(note);
  }, [noteId, note, title, visibility, proceedAfterDefaultNoteWarning, toast, t]);

  const handleConfirmDefaultNoteWarning = useCallback(() => {
    setDefaultNoteWarningOpen(false);
    if (!note) return;
    proceedAfterDefaultNoteWarning(note);
  }, [note, proceedAfterDefaultNoteWarning]);

  const handleConfirmPublicAnyLoggedInSave = useCallback(() => {
    setConfirmOpen(false);
    void performSaveNote();
  }, [performSaveNote]);

  return {
    handleSaveNote,
    confirmOpen,
    setConfirmOpen,
    handleConfirmPublicAnyLoggedInSave,
    defaultNoteWarningOpen,
    setDefaultNoteWarningOpen,
    handleConfirmDefaultNoteWarning,
    isSaving: updateNoteMutation.isPending,
  };
}
