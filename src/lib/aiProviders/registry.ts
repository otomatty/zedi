import { AI_PROVIDERS, type AISettings } from "@/types/ai";
import type { ProviderAvailability, UnifiedAIProvider } from "./types";
import { createOpenAIProvider } from "./openaiProvider";
import { createAnthropicProvider } from "./anthropicProvider";
import { createGoogleProvider } from "./googleProvider";

export function createProvider(settings: AISettings): UnifiedAIProvider {
  switch (settings.provider) {
    case "openai":
      return createOpenAIProvider(settings.apiKey);
    case "anthropic":
      return createAnthropicProvider(settings.apiKey);
    case "google":
      return createGoogleProvider(settings.apiKey);
    default: {
      const _exhaustive: never = settings.provider;
      throw new Error(`Unknown provider: ${_exhaustive}`);
    }
  }
}

export function getVisibleProviders(): typeof AI_PROVIDERS {
  return AI_PROVIDERS;
}

export async function checkAllProviderAvailability(
  settings: AISettings,
): Promise<ProviderAvailability[]> {
  const visible = getVisibleProviders();
  const results: ProviderAvailability[] = [];

  const isServerMode = settings.apiMode === "api_server";

  for (const providerMeta of visible) {
    const available = isServerMode || !providerMeta.requiresApiKey || !!settings.apiKey?.trim();
    const reason = available ? undefined : "API キーが未設定 / API key not configured";
    results.push({ providerId: providerMeta.id, available, reason });
  }

  return results;
}
