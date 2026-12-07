import React from "react";
import { useTranslation } from "react-i18next";
import { Sparkles, Zap } from "lucide-react";
import { Badge, Card, CardContent, CardDescription, CardHeader, CardTitle } from "@zedi/ui";
import { UsageMeter } from "./UsageMeter";

function formatDate(dateStr: string | null, locale: string | undefined): string {
  if (!dateStr) return "—";
  return new Date(dateStr).toLocaleDateString(locale, {
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

type StatusVariant = "default" | "secondary" | "destructive" | "outline";

function resolveStatusMeta(
  plan: "free" | "pro",
  status: string,
  t: (key: string) => string,
): { label: string; variant: StatusVariant } | null {
  if (plan !== "pro") return null;
  switch (status) {
    case "active":
      return { label: t("pricing.subscription.statusActive"), variant: "default" };
    case "canceled":
      return { label: t("pricing.subscription.statusCanceled"), variant: "destructive" };
    case "past_due":
      return { label: t("pricing.subscription.statusPastDue"), variant: "destructive" };
    case "trialing":
      return { label: t("pricing.subscription.statusTrialing"), variant: "outline" };
    default:
      // Unknown statuses must not silently impersonate "active" — render a
      // neutral fallback so the UI surfaces backend drift instead of hiding it.
      // 未知のステータスを "active" として隠さず、中立的なフォールバックを返して
      // バックエンドの差分を表に出す。
      return { label: t("pricing.subscription.statusUnknown"), variant: "secondary" };
  }
}

export interface PlanStatusCardProps {
  /** 解約済みでも期限内は "pro"。 */
  plan: "free" | "pro";
  status: string;
  billingInterval: "monthly" | "yearly" | null;
  /** ISO 8601 文字列。次回請求日の表示に使う。 */
  currentPeriodEnd: string | null;
  usage: {
    consumedUnits: number;
    budgetUnits: number;
    remainingUnits: number;
    usagePercent: number;
  };
  showCanceledNote?: boolean;
}

export const PlanStatusCard: React.FC<PlanStatusCardProps> = ({
  plan,
  status,
  billingInterval,
  currentPeriodEnd,
  usage,
  showCanceledNote = true,
}) => {
  const { t, i18n } = useTranslation();
  const locale = i18n.language;
  const isPro = plan === "pro";
  const isCanceled = status === "canceled";
  const statusMeta = resolveStatusMeta(plan, status, t);

  const billingIntervalLabel =
    billingInterval === "yearly"
      ? t("pricing.subscription.yearly")
      : billingInterval === "monthly"
        ? t("pricing.subscription.monthly")
        : "—";

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {isPro ? (
              <Zap className="text-primary h-5 w-5" />
            ) : (
              <Sparkles className="text-muted-foreground h-5 w-5" />
            )}
            <CardTitle className="text-lg">
              {isPro ? t("pricing.status.proPlan") : t("pricing.status.freePlan")}
            </CardTitle>
          </div>
          {statusMeta && <Badge variant={statusMeta.variant}>{statusMeta.label}</Badge>}
        </div>
        {isPro && isCanceled && currentPeriodEnd && showCanceledNote && (
          <CardDescription>
            {t("pricing.subscription.statusCanceledNote", {
              date: formatDate(currentPeriodEnd, locale),
            })}
          </CardDescription>
        )}
      </CardHeader>
      <CardContent className="space-y-4">
        {isPro && (
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div>
              <span className="text-muted-foreground">
                {t("pricing.subscription.billingLabel")}
              </span>
              <p className="font-medium">{billingIntervalLabel}</p>
            </div>
            <div>
              <span className="text-muted-foreground">
                {t("pricing.subscription.nextBillingLabel")}
              </span>
              <p className="font-medium">{formatDate(currentPeriodEnd, locale)}</p>
            </div>
          </div>
        )}
        <UsageMeter
          consumedUnits={usage.consumedUnits}
          budgetUnits={usage.budgetUnits}
          remainingUnits={usage.remainingUnits}
          usagePercent={usage.usagePercent}
        />
      </CardContent>
    </Card>
  );
};

export default PlanStatusCard;
