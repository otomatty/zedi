import { useCallback } from "react";
import { useTranslation } from "react-i18next";
import { useToast } from "@zedi/ui";
import { downloadPdf } from "@/lib/tiptapToHtml";

interface UsePdfExportReturn {
  handleExportPdf: () => Promise<void>;
}

export function usePdfExport(
  title: string,
  content: string,
  sourceUrl?: string | null,
): UsePdfExportReturn {
  const { t } = useTranslation();
  const { toast } = useToast();

  const handleExportPdf = useCallback(async () => {
    try {
      await downloadPdf(title, content, sourceUrl, {
        defaultTitle: t("notes.untitledPage"),
        attributionLabel: t("editor.pdfExport.sourceAttribution"),
      });
      toast({ title: t("editor.pdfExport.downloaded") });
    } catch {
      toast({
        title: t("editor.pdfExport.failed"),
        variant: "destructive",
      });
    }
  }, [title, content, sourceUrl, toast, t]);

  return { handleExportPdf };
}
