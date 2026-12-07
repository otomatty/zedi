// AI設定の保存/読み込み機能

import { encrypt, decrypt } from "./encryption";
import i18n from "@/i18n";
import { AI_PROVIDERS, AISettings, DEFAULT_AI_SETTINGS } from "@/types/ai";

const STORAGE_KEY = "zedi-ai-settings";

/** 同一タブ向けの通知。書き込み側では `storage` イベントが発火しないため別に送る。 */
export const AI_SETTINGS_CHANGED_EVENT = "zedi-ai-settings-changed";

function dispatchAISettingsChanged(): void {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new CustomEvent(AI_SETTINGS_CHANGED_EVENT));
  }
}

export async function saveAISettings(settings: AISettings): Promise<void> {
  try {
    const dataToStore = {
      ...settings,
      // APIキーのみ暗号化
      apiKey: settings.apiKey ? await encrypt(settings.apiKey) : "",
    };
    localStorage.setItem(STORAGE_KEY, JSON.stringify(dataToStore));
    dispatchAISettingsChanged();
  } catch (error) {
    console.error("Failed to save AI settings:", error);
    throw new Error(i18n.t("errors.aiSettingsSaveFailed"));
  }
}

/** apiMode がない旧データは `api_server` を既定とする。 */
export async function loadAISettings(): Promise<AISettings | null> {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (!stored) return null;

    const parsed = JSON.parse(stored) as AISettings;

    // 削除したプロバイダー（デスクトップ版の Claude Code など）の設定は破棄し、既定に戻す。
    // Settings saved for a removed provider (e.g. the desktop app's Claude Code) fall back
    // to the defaults.
    if (!AI_PROVIDERS.some((provider) => provider.id === parsed.provider)) {
      clearAISettings();
      return null;
    }

    // APIキーを復号化 / Decrypt the stored API key.
    if (parsed.apiKey) {
      parsed.apiKey = await decrypt(parsed.apiKey);
    }

    // 後方互換性: apiModeがない場合はデフォルトでアプリのサーバー経由とする。
    // Backward compatibility: default missing apiMode to the app's server.
    if (!parsed.apiMode) {
      parsed.apiMode = "api_server";
    }

    // 後方互換性: modelIdがない場合はprovider:modelから生成
    if (!parsed.modelId && parsed.model && parsed.provider) {
      parsed.modelId = `${parsed.provider}:${parsed.model}`;
    }

    return parsed;
  } catch (error) {
    console.error("Failed to load AI settings:", error);
    // 復号化に失敗した場合は設定をクリア
    clearAISettings();
    return null;
  }
}

export function clearAISettings(): void {
  localStorage.removeItem(STORAGE_KEY);
  dispatchAISettingsChanged();
}

/** api_server モードではシステムプロバイダーが使えるため常に true。 */
export async function isAIConfigured(): Promise<boolean> {
  const settings = await loadAISettings();
  if (!settings) {
    return true;
  }
  if (settings.apiMode === "api_server") {
    return true;
  }
  return settings.isConfigured;
}

export function getDefaultAISettings(): AISettings {
  return { ...DEFAULT_AI_SETTINGS };
}
