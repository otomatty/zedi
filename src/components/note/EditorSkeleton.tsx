import type React from "react";
import { useTranslation } from "react-i18next";
import { Skeleton } from "@zedi/ui";

const PARAGRAPH_GROUPS: readonly (readonly string[])[] = [
  ["w-[92%]", "w-[88%]", "w-[60%]"],
  ["w-[95%]", "w-[78%]"],
  ["w-[90%]", "w-[85%]", "w-[70%]", "w-[40%]"],
] as const;

export function EditorSkeleton(): React.ReactElement {
  const { t } = useTranslation();

  return (
    <div
      role="status"
      aria-busy="true"
      aria-live="polite"
      aria-label={t("editor.collaborationLoading")}
      data-testid="editor-skeleton"
      className="min-h-[calc(100vh-200px)] space-y-6 py-4"
    >
      {PARAGRAPH_GROUPS.map((lines, groupIndex) => (
        <div key={`paragraph-${groupIndex}`} className="space-y-3">
          {lines.map((widthClass, lineIndex) => (
            <Skeleton
              key={`line-${groupIndex}-${lineIndex}`}
              data-testid="editor-skeleton-line"
              className={`h-4 ${widthClass}`}
            />
          ))}
        </div>
      ))}
    </div>
  );
}
