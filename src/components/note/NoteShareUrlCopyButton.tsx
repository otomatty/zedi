import React, { useCallback, useMemo } from "react";
import { Link2 } from "lucide-react";
import { Button, useToast } from "@zedi/ui";
import { useTranslation } from "react-i18next";
import type { NoteVisibility } from "@/types/note";

/** private / restricted は URL を知っていてもアクセスできないので対象外。 */
const COPYABLE_VISIBILITIES: ReadonlySet<NoteVisibility> = new Set(["public", "unlisted"]);

export interface NoteShareUrlCopyButtonProps {
  noteId: string;
  visibility: NoteVisibility;
  className?: string;
}

export const NoteShareUrlCopyButton: React.FC<NoteShareUrlCopyButtonProps> = ({
  noteId,
  visibility,
  className,
}) => {
  const { t } = useTranslation();
  const { toast } = useToast();

  const noteUrl = useMemo(() => {
    if (typeof window === "undefined") return "";
    return `${window.location.origin}/notes/${noteId}`;
  }, [noteId]);

  const handleCopy = useCallback(async () => {
    if (!noteUrl) return;
    try {
      await navigator.clipboard.writeText(noteUrl);
      toast({ title: t("notes.linkCopied") });
    } catch (error) {
      console.error("Failed to copy share url:", error);
      toast({ title: t("notes.linkCopyFailed"), variant: "destructive" });
    }
  }, [noteUrl, t, toast]);

  if (!COPYABLE_VISIBILITIES.has(visibility)) return null;

  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      onClick={handleCopy}
      aria-label={t("notes.copyShareUrlAria")}
      title={t("notes.copyShareUrlAria")}
      className={className}
    >
      <Link2 className="h-4 w-4" aria-hidden />
    </Button>
  );
};

export default NoteShareUrlCopyButton;
