// 一般設定の型定義

export type ThemeMode = "system" | "light" | "dark";

export type EditorFontSize = "small" | "medium" | "large" | "custom";

export type UILocale = "ja" | "en";

export interface GeneralSettings {
  theme: ThemeMode;
  editorFontSize: EditorFontSize;
  /** カスタムフォントサイズ（editorFontSize が "custom" のときのみ使用） */
  customFontSizePx?: number;
  locale: UILocale;
}

export const DEFAULT_GENERAL_SETTINGS: GeneralSettings = {
  theme: "system",
  editorFontSize: "medium",
  locale: "ja",
};

/** 表示名は i18n `generalSettings.theme.*`。 */
export const THEME_OPTIONS: { value: ThemeMode }[] = [
  { value: "system" },
  { value: "light" },
  { value: "dark" },
];

/** 表示名は i18n `generalSettings.fontSize.*`。 */
export const FONT_SIZE_OPTIONS: { value: EditorFontSize; px: number | null }[] = [
  { value: "small", px: 14 },
  { value: "medium", px: 16 },
  { value: "large", px: 18 },
  { value: "custom", px: null },
];

/** 表示名は i18n `generalSettings.locales.*`。 */
export const LOCALE_OPTIONS: { value: UILocale }[] = [{ value: "ja" }, { value: "en" }];
