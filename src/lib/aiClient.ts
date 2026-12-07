// AIクライアント生成と接続テスト機能

import OpenAI from "openai";
import Anthropic from "@anthropic-ai/sdk";
import { GoogleGenAI } from "@google/genai";
import i18n from "@/i18n";
import { AISettings, AIProviderType, CachedModels, getDefaultModels } from "@/types/ai";

export type AIClient = OpenAI | Anthropic | GoogleGenAI;

// モデルキャッシュのストレージキー
const MODELS_CACHE_KEY = "zedi-ai-models-cache";
// キャッシュの有効期限（24時間）
const CACHE_TTL = 24 * 60 * 60 * 1000;

export function createAIClient(settings: AISettings): AIClient {
  switch (settings.provider) {
    case "openai":
      return new OpenAI({
        apiKey: settings.apiKey,
        dangerouslyAllowBrowser: true,
      });
    case "anthropic":
      return new Anthropic({
        apiKey: settings.apiKey,
      });
    case "google":
      return new GoogleGenAI({ apiKey: settings.apiKey });
    default: {
      const _exhaustive: never = settings.provider;
      throw new Error(`Unknown provider: ${_exhaustive}`);
    }
  }
}

export interface ConnectionTestResult {
  success: boolean;
  message: string;
  error?: string;
  models?: string[]; // 取得したモデル一覧
}

export function getCachedModels(provider: AIProviderType): string[] | null {
  try {
    const cached = localStorage.getItem(MODELS_CACHE_KEY);
    if (!cached) return null;

    const allCached: Record<string, CachedModels> = JSON.parse(cached);
    const providerCache = allCached[provider];

    if (!providerCache) return null;

    // キャッシュが期限切れかチェック
    if (Date.now() - providerCache.cachedAt > CACHE_TTL) {
      return null;
    }

    return providerCache.models;
  } catch {
    return null;
  }
}

export function saveCachedModels(provider: AIProviderType, models: string[]): void {
  try {
    const cached = localStorage.getItem(MODELS_CACHE_KEY);
    const allCached: Record<string, CachedModels> = cached ? JSON.parse(cached) : {};

    allCached[provider] = {
      provider,
      models,
      cachedAt: Date.now(),
    };

    localStorage.setItem(MODELS_CACHE_KEY, JSON.stringify(allCached));
  } catch (error) {
    console.error("Failed to cache models:", error);
  }
}

export function clearModelsCache(): void {
  localStorage.removeItem(MODELS_CACHE_KEY);
}

export function getAvailableModels(provider: AIProviderType): string[] {
  const cached = getCachedModels(provider);
  if (cached && cached.length > 0) {
    return cached;
  }
  return getDefaultModels(provider);
}

async function fetchOpenAIModels(apiKey: string): Promise<string[]> {
  const client = new OpenAI({
    apiKey,
    dangerouslyAllowBrowser: true,
  });

  const models = await client.models.list();

  // GPTモデルのみをフィルタリングし、チャット向けモデルを抽出
  const gptModels = models.data
    .filter((m) => {
      const id = m.id.toLowerCase();
      // チャット向けGPTモデルをフィルタ
      return (
        (id.includes("gpt-4") || id.includes("gpt-3.5")) &&
        !id.includes("instruct") &&
        !id.includes("vision") &&
        !id.includes("audio") &&
        !id.includes("realtime")
      );
    })
    .map((m) => m.id)
    .sort((a, b) => {
      // gpt-4o系を優先、その後gpt-4、最後にgpt-3.5
      const order = (id: string) => {
        if (id.includes("gpt-4o")) return 0;
        if (id.includes("gpt-4")) return 1;
        return 2;
      };
      return order(a) - order(b);
    });

  return gptModels.length > 0 ? gptModels : getDefaultModels("openai");
}

async function fetchGoogleModels(apiKey: string): Promise<string[]> {
  // Google AI SDKはlistModels()を直接サポートしていないため、REST APIを使用
  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models?key=${apiKey}`,
  );

  if (!response.ok) {
    throw new Error(`Failed to fetch models: ${response.statusText}`);
  }

  const data = await response.json();

  // Geminiモデルのみをフィルタリング
  const geminiModels = (data.models || [])
    .filter((m: { name: string; supportedGenerationMethods?: string[] }) => {
      const name = m.name.replace("models/", "");
      return name.includes("gemini") && m.supportedGenerationMethods?.includes("generateContent");
    })
    .map((m: { name: string }) => m.name.replace("models/", ""))
    .sort((a: string, b: string) => {
      // gemini-2.5系を優先、その後2.0、最後に1.5
      const order = (id: string) => {
        if (id.includes("2.5")) return 0;
        if (id.includes("2.0")) return 1;
        if (id.includes("1.5-pro")) return 2;
        if (id.includes("1.5-flash")) return 3;
        return 4;
      };
      return order(a) - order(b);
    });

  return geminiModels.length > 0 ? geminiModels : getDefaultModels("google");
}

async function testOpenAIConnection(apiKey: string): Promise<ConnectionTestResult> {
  try {
    const models = await fetchOpenAIModels(apiKey);

    // モデル取得成功時にキャッシュに保存
    saveCachedModels("openai", models);

    return {
      success: true,
      message: i18n.t("errors.connectionSuccessWithModels", { count: models.length }),
      models,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    if (errorMessage.includes("401") || errorMessage.includes("invalid_api_key")) {
      return {
        success: false,
        message: i18n.t("errors.apiKeyInvalid"),
        error: errorMessage,
      };
    }

    return {
      success: false,
      message: i18n.t("errors.apiConnectionFailed"),
      error: errorMessage,
    };
  }
}

/** Anthropic はモデル一覧 API を公開していないため、既定モデルを使う。 */
async function testAnthropicConnection(apiKey: string): Promise<ConnectionTestResult> {
  try {
    const client = new Anthropic({
      apiKey,
    });

    // 最小限のメッセージを送信して接続確認
    const response = await client.messages.create({
      model: "claude-3-haiku-20240307",
      max_tokens: 10,
      messages: [{ role: "user", content: "Hi" }],
    });

    if (response.id) {
      // Anthropicはモデル一覧APIがないため、デフォルトモデルを返す
      const models = getDefaultModels("anthropic");
      return {
        success: true,
        message: i18n.t("errors.anthropicConnectionSuccess"),
        models,
      };
    }

    return {
      success: false,
      message: i18n.t("errors.unexpectedResponseFormat"),
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    if (errorMessage.includes("401") || errorMessage.includes("authentication")) {
      return {
        success: false,
        message: i18n.t("errors.apiKeyInvalid"),
        error: errorMessage,
      };
    }

    return {
      success: false,
      message: i18n.t("errors.apiConnectionFailed"),
      error: errorMessage,
    };
  }
}

async function testGoogleConnection(apiKey: string): Promise<ConnectionTestResult> {
  try {
    // モデル一覧を取得
    const models = await fetchGoogleModels(apiKey);

    // モデル取得成功時にキャッシュに保存
    saveCachedModels("google", models);

    return {
      success: true,
      message: i18n.t("errors.connectionSuccessWithModels", { count: models.length }),
      models,
    };
  } catch (error) {
    const errorMessage = error instanceof Error ? error.message : "Unknown error";

    if (errorMessage.includes("API_KEY_INVALID") || errorMessage.includes("400")) {
      return {
        success: false,
        message: i18n.t("errors.apiKeyInvalid"),
        error: errorMessage,
      };
    }

    return {
      success: false,
      message: i18n.t("errors.apiConnectionFailed"),
      error: errorMessage,
    };
  }
}

export async function testConnection(
  provider: AIProviderType,
  apiKey: string,
): Promise<ConnectionTestResult> {
  if (!apiKey || apiKey.trim() === "") {
    return {
      success: false,
      message: i18n.t("errors.apiKeyRequired"),
    };
  }

  switch (provider) {
    case "openai":
      return testOpenAIConnection(apiKey);
    case "anthropic":
      return testAnthropicConnection(apiKey);
    case "google":
      return testGoogleConnection(apiKey);
    default: {
      const _exhaustive: never = provider;
      return {
        success: false,
        message: i18n.t("errors.unknownProvider", { provider: _exhaustive }),
      };
    }
  }
}
