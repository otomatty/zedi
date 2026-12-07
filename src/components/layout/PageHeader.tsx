import React from "react";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@zedi/ui";
import Container from "@/components/layout/Container";

export interface PageHeaderProps {
  title?: React.ReactNode;
  titleAdornment?: React.ReactNode;
  backTo?: string;
  backLabel?: string;
  actions?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}

export const PageHeader: React.FC<PageHeaderProps> = ({
  title,
  titleAdornment,
  backTo,
  backLabel = "Back",
  actions,
  children,
  className,
}) => {
  return (
    <div className={className}>
      <Container className="flex min-h-14 flex-wrap items-center justify-between gap-3 py-2">
        <div className="flex min-w-0 items-center gap-3">
          {backTo && (
            <Button
              asChild
              variant="ghost"
              size="icon"
              // Override `size="icon"` (h-10 w-10) and the base `[&_svg]:size-4`
              // so the back button is a touch larger and easier to tap on
              // mobile without dwarfing neighbouring controls.
              // `size="icon"`（h-10 w-10）と基底の `[&_svg]:size-4` を上書きし、
              // 戻るボタンを少し大きくしてモバイルでもタップしやすくする。
              // ただし周囲のコントロールを圧倒しない程度に抑える。
              className="h-11 w-11 shrink-0 [&_svg]:size-6"
            >
              <Link to={backTo} aria-label={backLabel}>
                <ArrowLeft aria-hidden />
              </Link>
            </Button>
          )}
          {title != null && (
            <div className="flex min-w-0 items-center gap-2">
              {typeof title === "string" ? (
                <h1 className="truncate text-lg font-semibold sm:text-xl">{title}</h1>
              ) : (
                title
              )}
              {titleAdornment}
            </div>
          )}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-2">{actions}</div>}
      </Container>
      {children && (
        <Container className="pb-3">
          <div className="min-w-0">{children}</div>
        </Container>
      )}
    </div>
  );
};

export default PageHeader;
