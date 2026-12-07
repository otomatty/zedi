import type { AICapabilities, AIProviderType } from "@/types/ai";

export interface AIRequest {
  prompt: string;
  model: string;
  messages: Array<{ role: "user" | "assistant" | "system"; content: string }>;
  options?: {
    temperature?: number;
    maxTokens?: number;
    stream?: boolean;
    cwd?: string;
    maxTurns?: number;
    allowedTools?: string[];
  };
}

export interface AIStreamChunk {
  type: "text" | "tool_use_start" | "tool_use_complete" | "error" | "done";
  content: string;
  toolName?: string;
}

export interface UnifiedAIProvider {
  readonly id: AIProviderType;
  readonly name: string;
  readonly capabilities: AICapabilities;
  query(request: AIRequest, signal?: AbortSignal): AsyncIterable<AIStreamChunk>;
  abort(): void;
  isAvailable(): Promise<boolean>;
}

export interface ProviderAvailability {
  providerId: AIProviderType;
  available: boolean;
  reason?: string;
}
