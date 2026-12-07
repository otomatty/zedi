import i18n from "@/i18n";

/** 日本語以外は `en-US` にフォールバックする。 */
export function getActiveLocale(): "ja-JP" | "en-US" {
  const lang = i18n.language?.split("-")[0];
  if (lang === "ja") return "ja-JP";
  return "en-US";
}

/** 不正な入力はそのまま返す。 */
export function formatDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) {
    return iso;
  }
  return date.toLocaleDateString(getActiveLocale(), {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
}

export function formatNumber(value: number): string {
  return value.toLocaleString(getActiveLocale());
}
