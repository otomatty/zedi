import type { NoteEditPermission, NoteVisibility } from "@/types/note";

export function isPublicAnyLoggedInCombo(
  visibility: NoteVisibility,
  editPermission: NoteEditPermission,
): boolean {
  return (
    (visibility === "public" || visibility === "unlisted") && editPermission === "any_logged_in"
  );
}

export function shouldConfirmPublicAnyLoggedInSave(
  visibility: NoteVisibility,
  editPermission: NoteEditPermission,
  previousVisibility: NoteVisibility,
  previousEditPermission: NoteEditPermission,
): boolean {
  if (!isPublicAnyLoggedInCombo(visibility, editPermission)) return false;
  return !isPublicAnyLoggedInCombo(previousVisibility, previousEditPermission);
}

/** `public` は検索対象、`unlisted` も URL を知る人なら閲覧できるため、既定ノートの個人メモが流出しうる。 */
export function isShareableVisibility(visibility: NoteVisibility): boolean {
  return visibility === "public" || visibility === "unlisted";
}

/** 遷移時だけ警告する。公開済みの既定ノートを再保存(タイトル編集など)するときは出さない。 */
export function shouldConfirmDefaultNotePublicSave(
  isDefault: boolean,
  visibility: NoteVisibility,
  previousVisibility: NoteVisibility,
): boolean {
  if (!isDefault) return false;
  if (!isShareableVisibility(visibility)) return false;
  return !isShareableVisibility(previousVisibility);
}
