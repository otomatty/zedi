import { Link } from "react-router-dom";
import { Settings, Users } from "lucide-react";
import { Button } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import type { Note, NoteAccessRole } from "@/types/note";

export interface NoteViewHeaderActionsProps {
  note: Note;
  canManageMembers: boolean;
  canView: boolean;
  userRole: NoteAccessRole;
}

export function NoteViewHeaderActions({
  note,
  canManageMembers,
  canView,
  userRole,
}: NoteViewHeaderActionsProps) {
  const { t } = useTranslation();

  if (canManageMembers) {
    return (
      <Button
        asChild
        variant="ghost"
        size="icon"
        aria-label={t("notes.openSettings")}
        title={t("notes.openSettings")}
      >
        <Link to={`/notes/${note.id}/settings`}>
          <Settings className="h-4 w-4" aria-hidden />
        </Link>
      </Button>
    );
  }

  // editor / viewer 向け read-only エントリ。canView=false の guest / none は
  // 何も出さない。editor は members、viewer は visibility をランディングに
  // 使う（サイドナビで他セクションへ移動可）。
  // Read-only entry for editor / viewer. Guests with no view access see
  // nothing. Editors land on members (richest read-only view); viewers land
  // on visibility (the only section they can see).
  if (!canView) return null;
  if (userRole !== "editor" && userRole !== "viewer") return null;

  const target =
    userRole === "editor"
      ? `/notes/${note.id}/settings/members`
      : `/notes/${note.id}/settings/visibility`;

  return (
    <Button
      asChild
      variant="ghost"
      size="icon"
      aria-label={t("notes.openShareSettingsReadOnly")}
      title={t("notes.openShareSettingsReadOnly")}
    >
      <Link to={target}>
        <Users className="h-4 w-4" aria-hidden />
      </Link>
    </Button>
  );
}
