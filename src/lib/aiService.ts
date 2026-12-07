import i18n from "@/i18n";
import {
  type AISettings,
  type APIMode,
  type AIProviderType,
  type AIResponseUsage,
} from "@/types/ai";
import { callOpenAI, callAnthropic, callGoogle } from "./aiServiceDirectProviders";
import { callAIWithServer } from "./aiServiceServer";

export interface AIServiceRequest {
  provider: AIProviderType;
  model: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  options?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
    feature?: string; // "wiki_generation" | "mermaid_generation" | "chat"
    webSearchOptions?: { search_context_size: "medium" | "low" | "high" };
    useWebSearch?: boolean;
    useGoogleSearch?: boolean;
  };
}

export interface AIServiceResponse {
  content: string;
  finishReason?: string;
  usage?: AIResponseUsage;
}

export interface AIServiceCallbacks {
  onChunk?: (chunk: string) => void;
  onComplete?: (response: AIServiceResponse) => void;
  onError?: (error: Error) => void;
  onUsageUpdate?: (usage: AIResponseUsage) => void;
}

/** apiMode が未設定なら apiKey の有無に関わらず `api_server`。自分のキーを使うには明示的な選択が必要。 */
export function getEffectiveAPIMode(settings: AISettings): APIMode {
  return settings.apiMode ?? "api_server";
}

export function shouldUseUserAPIKey(settings: AISettings): boolean {
  return getEffectiveAPIMode(settings) === "user_api_key";
}

export async function callAIService(
  settings: AISettings,
  request: AIServiceRequest,
  callbacks: AIServiceCallbacks,
  abortSignal?: AbortSignal,
): Promise<void> {
  const apiMode = getEffectiveAPIMode(settings);

  if (apiMode === "user_api_key") {
    return await callAIWithUserKey(settings, request, callbacks, abortSignal);
  }

  return await callAIWithServer(
    { ...request, model: settings.modelId ?? request.model },
    callbacks,
    abortSignal,
  );
}

async function callAIWithUserKey(
  settings: AISettings,
  request: AIServiceRequest,
  callbacks: AIServiceCallbacks,
  abortSignal?: AbortSignal,
): Promise<void> {
  try {
    switch (settings.provider) {
      case "openai":
        await callOpenAI(settings, request, callbacks, abortSignal);
        break;
      case "anthropic":
        await callAnthropic(settings, request, callbacks, abortSignal);
        break;
      case "google":
        await callGoogle(settings, request, callbacks, abortSignal);
        break;
      default: {
        const _exhaustive: never = settings.provider;
        throw new Error(`Unknown provider: ${_exhaustive}`);
      }
    }
  } catch (error) {
    callbacks.onError?.(
      error instanceof Error ? error : new Error(i18n.t("errors.aiApiCallError")),
    );
  }
}

// Re-export from sub-modules for backward compatibility
// サブモジュールからの再エクスポート（後方互換性）
export { FetchServerModelsError, fetchServerModels, fetchUsage } from "./aiServiceModels";
