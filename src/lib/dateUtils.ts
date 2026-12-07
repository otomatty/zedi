import { format, isToday, isYesterday, parseISO } from "date-fns";
import { ja, enUS } from "date-fns/locale";
import type { Locale } from "date-fns/locale";
import i18n from "@/i18n";
import type { Page, DateGroup } from "@/types/page";

/** 日本語以外は en-US にフォールバックする(言語追加時に日本語表記が混ざらないようにするため)。 */
export function getActiveLocale(): Locale {
  const lang = i18n.language?.split("-")[0];
  if (lang === "ja") return ja;
  return enUS;
}

export function formatDateLabel(date: Date): string {
  const locale = getActiveLocale();
  if (isToday(date)) {
    const inner = format(date, i18n.t("common.date.format.labelToday"), { locale });
    return i18n.t("common.date.today", { date: inner });
  }
  if (isYesterday(date)) {
    const inner = format(date, i18n.t("common.date.format.labelToday"), { locale });
    return i18n.t("common.date.yesterday", { date: inner });
  }
  return format(date, i18n.t("common.date.format.labelOther"), { locale });
}

/** UTC ではなくローカル時刻の日付キー。 */
export function getDateKey(timestamp: number): string {
  return format(new Date(timestamp), "yyyy-MM-dd");
}

export function groupPagesByDate(pages: Page[]): DateGroup[] {
  const groups: Map<string, Page[]> = new Map();

  // Sort pages by updatedAt descending.
  // ページを updatedAt で降順にソート。
  const sortedPages = [...pages]
    .filter((p) => !p.isDeleted)
    .sort((a, b) => b.updatedAt - a.updatedAt);

  sortedPages.forEach((page) => {
    const dateKey = getDateKey(page.updatedAt);
    const existing = groups.get(dateKey) || [];
    groups.set(dateKey, [...existing, page]);
  });

  // Convert to array and sort by date descending.
  // 配列に変換し、日付降順で並べる。
  const result: DateGroup[] = [];
  const sortedKeys = Array.from(groups.keys()).sort((a, b) => b.localeCompare(a));

  sortedKeys.forEach((dateKey) => {
    const date = parseISO(dateKey);
    const pages = groups.get(dateKey);
    if (pages) {
      result.push({
        date: dateKey,
        label: formatDateLabel(date),
        pages,
      });
    }
  });

  return result;
}

/** 1 週間を超えると `M/d` 形式の日付にフォールバックする。 */
export function formatTimeAgo(timestamp: number): string {
  const seconds = Math.floor((Date.now() - timestamp) / 1000);

  if (seconds < 60) return i18n.t("common.date.justNow");
  if (seconds < 3600) return i18n.t("common.date.minutesAgo", { count: Math.floor(seconds / 60) });
  if (seconds < 86400) return i18n.t("common.date.hoursAgo", { count: Math.floor(seconds / 3600) });
  if (seconds < 604800)
    return i18n.t("common.date.daysAgo", { count: Math.floor(seconds / 86400) });

  return format(new Date(timestamp), i18n.t("common.date.format.shortMonthDay"), {
    locale: getActiveLocale(),
  });
}
