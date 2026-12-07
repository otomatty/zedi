import React from "react";
import { cn } from "@zedi/ui";

export type TagChipVariant = "tag" | "ghost" | "untagged";

export interface TagChipProps {
  label: string;
  /** `undefined` のときは件数バッジを描画しない。 */
  count?: number;
  selected: boolean;
  variant: TagChipVariant;
  disabled?: boolean;
  onToggle: () => void;
}

const variantStyles: Record<TagChipVariant, { selected: string; idle: string }> = {
  tag: {
    selected: "bg-primary text-primary-foreground border-primary hover:bg-primary/90",
    idle: "bg-background text-foreground border-border hover:bg-muted",
  },
  ghost: {
    selected: "bg-primary text-primary-foreground border-primary hover:bg-primary/90",
    idle: "bg-background text-muted-foreground border-dashed border-border hover:bg-muted hover:text-foreground",
  },
  untagged: {
    selected: "bg-secondary text-secondary-foreground border-secondary hover:bg-secondary/80",
    idle: "bg-background text-muted-foreground border-dashed border-border italic hover:bg-muted hover:text-foreground",
  },
};

export const TagChip: React.FC<TagChipProps> = ({
  label,
  count,
  selected,
  variant,
  disabled,
  onToggle,
}) => {
  const style = selected ? variantStyles[variant].selected : variantStyles[variant].idle;
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-pressed={selected}
      disabled={disabled}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition-colors",
        "focus-visible:ring-ring focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none",
        "disabled:cursor-not-allowed disabled:opacity-50",
        style,
      )}
    >
      <span className="max-w-[14ch] truncate" title={label}>
        {variant === "untagged" ? label : `#${label}`}
      </span>
      {count !== undefined && (
        <span
          className={cn(
            "rounded-full px-1.5 text-[10px] tabular-nums",
            selected ? "bg-background/20" : "bg-muted/50",
          )}
        >
          {count}
        </span>
      )}
    </button>
  );
};

export default TagChip;
