import React from "react";
import { Check, Loader2 } from "lucide-react";
import { useTranslation } from "react-i18next";

export type SectionSaveStatusState = "idle" | "saving" | "saved";

export interface SectionSaveStatusProps {
  status: SectionSaveStatusState;
}

export const SectionSaveStatus: React.FC<SectionSaveStatusProps> = ({ status }) => {
  const { t } = useTranslation();

  if (status === "idle") return null;

  if (status === "saving") {
    return (
      <div
        className="text-muted-foreground flex items-center gap-1.5 text-sm"
        role="status"
        aria-live="polite"
      >
        <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
        <span>{t("settings.saving")}</span>
      </div>
    );
  }

  return (
    <div
      className="text-muted-foreground flex items-center gap-1.5 text-sm"
      role="status"
      aria-live="polite"
    >
      <Check className="h-4 w-4 text-green-600 dark:text-green-500" aria-hidden />
      <span>{t("settings.saved")}</span>
    </div>
  );
};
