import React, { useCallback, useMemo, useState } from "react";
import { Link, matchPath, useLocation } from "react-router-dom";
import { ChevronsUpDown, ListTree, Plus } from "lucide-react";
import {
  cn,
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
  ScrollArea,
} from "@zedi/ui";
import { useTranslation } from "react-i18next";
import { useAuth } from "@/hooks/auth/useAuth";
import { useMyNote, useNotes } from "@/hooks/notes/useNoteQueries";
import { buildSwitcherNotes } from "@/lib/noteListSections";
import { isNotePinned } from "@/lib/notePinnedStorage";
import { usePinnedNotes } from "@/hooks/notes/usePinnedNotes";
import { NoteSwitcherRow } from "./NoteListRow";

/** /notes/:noteId 系のみ有効。/notes, /notes/me, /notes/discover, /notes/official-guide はノートビューではないので対象外。 */
function resolveActiveNoteId(pathname: string): string | null {
  const reservedSegments = new Set(["me", "discover", "official-guide"]);
  const match = matchPath({ path: "/notes/:noteId", end: false }, pathname);
  const id = match?.params.noteId;
  if (!id) return null;
  if (reservedSegments.has(id)) return null;
  return id;
}

export type NoteTitleSwitcherVariant = "heading" | "subtitle";

interface NoteTitleSwitcherProps {
  noteId: string;
  noteTitle: string;
  variant?: NoteTitleSwitcherVariant;
  className?: string;
}

const triggerVariantClass: Record<NoteTitleSwitcherVariant, string> = {
  heading: "text-foreground text-xl font-semibold gap-2.5 -ml-2 px-3 py-1.5",
  subtitle: "text-muted-foreground text-sm gap-2 px-3 py-1.5",
};

export const NoteTitleSwitcher: React.FC<NoteTitleSwitcherProps> = ({
  noteId,
  noteTitle,
  variant = "heading",
  className,
}) => {
  const { t } = useTranslation();
  const { isSignedIn } = useAuth();
  const isAuthed = isSignedIn === true;
  const [open, setOpen] = useState(false);
  const close = useCallback(() => setOpen(false), []);

  const notesQuery = useNotes();
  const myNoteQuery = useMyNote({ enabled: isAuthed });
  const defaultNoteId = myNoteQuery.data?.id ?? null;
  const { pinnedIds } = usePinnedNotes({ defaultNoteId });

  const location = useLocation();
  const activeNoteId = useMemo(
    () => resolveActiveNoteId(location.pathname) ?? noteId,
    [location.pathname, noteId],
  );

  const switcherNotes = useMemo(
    () => buildSwitcherNotes(notesQuery.data ?? [], pinnedIds, defaultNoteId),
    [notesQuery.data, pinnedIds, defaultNoteId],
  );

  const displayTitle = noteTitle.trim().length > 0 ? noteTitle : t("notes.untitledNote");
  const variantClass = triggerVariantClass[variant];

  if (!isAuthed) {
    return (
      <span className={cn("inline-block whitespace-nowrap", variantClass, className)}>
        {displayTitle}
      </span>
    );
  }

  const isLoading = notesQuery.isLoading;
  const isEmpty = !isLoading && switcherNotes.length === 0;

  return (
    <DropdownMenu open={open} onOpenChange={setOpen}>
      <DropdownMenuTrigger asChild>
        <button
          type="button"
          aria-label={t("notes.switcher.trigger")}
          className={cn(
            "group hover:bg-muted/70 focus-visible:ring-ring data-[state=open]:bg-muted inline-flex items-center rounded-lg text-left transition-colors focus-visible:ring-2 focus-visible:outline-none",
            variantClass,
            className,
          )}
        >
          <span className="whitespace-nowrap">{displayTitle}</span>
          <ChevronsUpDown
            aria-hidden="true"
            className={cn(
              "text-muted-foreground shrink-0 opacity-70 transition-opacity group-hover:opacity-100 group-data-[state=open]:opacity-100",
              variant === "heading" ? "h-5 w-5" : "h-4 w-4",
            )}
          />
        </button>
      </DropdownMenuTrigger>
      <DropdownMenuContent
        align="start"
        sideOffset={8}
        className="max-w-[min(38rem,calc(100vw-2rem))] min-w-80 overflow-hidden rounded-xl p-0 shadow-lg"
      >
        <DropdownMenuLabel className="text-muted-foreground px-4 pt-3 pb-2 text-[10px] font-semibold tracking-[0.08em] uppercase">
          {t("notes.switcher.heading")}
        </DropdownMenuLabel>

        {isLoading && (
          <p role="status" aria-live="polite" className="text-muted-foreground px-4 pb-3 text-sm">
            {t("notes.switcher.loading")}
          </p>
        )}

        {isEmpty && (
          <p className="text-muted-foreground px-4 pb-3 text-sm">{t("notes.switcher.empty")}</p>
        )}

        {!isLoading && switcherNotes.length > 0 && (
          <ScrollArea className="max-h-80">
            <div className="space-y-0.5 px-2 pb-2">
              {switcherNotes.map((note) => (
                <DropdownMenuItem
                  key={note.id}
                  asChild
                  onSelect={close}
                  className="cursor-pointer p-0 focus:bg-transparent"
                >
                  <NoteSwitcherRow
                    note={note}
                    isDefault={note.id === defaultNoteId}
                    isActive={note.id === activeNoteId}
                    isPinned={isNotePinned(note.id, pinnedIds) || note.id === defaultNoteId}
                    onSelect={close}
                  />
                </DropdownMenuItem>
              ))}
            </div>
          </ScrollArea>
        )}

        <DropdownMenuSeparator className="my-0" />
        <div className="space-y-0.5 px-2 py-2">
          <DropdownMenuItem
            asChild
            onSelect={close}
            className="cursor-pointer gap-3 rounded-md px-2.5 py-2"
          >
            <Link to="/notes?new=1" className="flex w-full items-center gap-3">
              <span className="bg-muted text-muted-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                <Plus aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm font-medium">{t("notes.switcher.newNote")}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem
            asChild
            onSelect={close}
            className="cursor-pointer gap-3 rounded-md px-2.5 py-2"
          >
            <Link to="/notes" className="flex w-full items-center gap-3">
              <span className="bg-muted text-muted-foreground flex h-7 w-7 shrink-0 items-center justify-center rounded-full">
                <ListTree aria-hidden="true" className="h-3.5 w-3.5" />
              </span>
              <span className="text-sm font-medium">{t("notes.switcher.allNotes")}</span>
            </Link>
          </DropdownMenuItem>
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  );
};

export default NoteTitleSwitcher;
