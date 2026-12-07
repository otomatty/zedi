import type { Dispatch, MutableRefObject, SetStateAction } from "react";
import type { ChatMessage, ChatTreeState, ReferencedPage } from "@/types/aiChat";
import type { AISettings } from "@/types/ai";
import { callAIService, type AIServiceRequest } from "@/lib/aiService";
import { parseActions } from "@/lib/aiChat/aiChatActions";
import { useAIChatStore } from "@/stores/aiChatStore";
import { patchMessageInTree } from "@/lib/messageTree";

export function buildApiPayload(
  basePath: ChatMessage[],
  userMessage: ChatMessage | null,
): AIServiceRequest["messages"] {
  const tail = userMessage ? [userMessage] : [];
  return [...basePath, ...tail].map((m) => ({ role: m.role, content: m.content }));
}

// 同じ `id` は最初の出現を残す。
export function dedupeReferencedPagesById(refs: ReferencedPage[]): ReferencedPage[] {
  return refs.filter((ref, idx, arr) => arr.findIndex((r) => r.id === ref.id) === idx);
}

export function collectReferencedPagesFromMessages(messages: ChatMessage[]): ReferencedPage[] {
  return dedupeReferencedPagesById(messages.flatMap((m) => m.referencedPages ?? []));
}

export function resolveEffectiveAIModel(settings: AISettings): {
  effectiveSettings: AISettings;
  modelDisplayName: string;
} {
  const { selectedModel } = useAIChatStore.getState();
  const effectiveProvider = selectedModel?.provider ?? settings.provider;
  const effectiveModel = selectedModel?.model ?? settings.model;
  const effectiveModelId = selectedModel?.id ?? settings.modelId;
  const modelDisplayName = selectedModel?.displayName ?? effectiveModel;
  return {
    effectiveSettings: {
      ...settings,
      provider: effectiveProvider,
      model: effectiveModel,
      modelId: effectiveModelId,
    },
    modelDisplayName,
  };
}

export function patchAssistantSettingsLoadFailure(
  setTree: Dispatch<SetStateAction<ChatTreeState>>,
  assistantMessageId: string,
  errorMessage: string,
  setStreaming: (value: boolean) => void,
  setError: (value: string | null) => void,
): void {
  setTree((prev) => ({
    ...prev,
    messageMap: patchMessageInTree(prev.messageMap, assistantMessageId, {
      content: "",
      isStreaming: false,
      error: errorMessage,
    }),
  }));
  setStreaming(false);
  setError(errorMessage);
}

export type StreamAssistantCompletionDeps = {
  assistantMessageId: string;
  modelDisplayName: string;
  streamingContentRef: MutableRefObject<string>;
  setTree: Dispatch<SetStateAction<ChatTreeState>>;
  setStreaming: (value: boolean) => void;
  setError: (value: string | null) => void;
};

export async function streamAssistantCompletion(
  effectiveSettings: AISettings,
  request: AIServiceRequest,
  signal: AbortSignal,
  deps: StreamAssistantCompletionDeps,
): Promise<void> {
  const {
    assistantMessageId,
    modelDisplayName,
    streamingContentRef,
    setTree,
    setStreaming,
    setError,
  } = deps;

  try {
    await callAIService(
      effectiveSettings,
      request,
      {
        onChunk: (chunk) => {
          streamingContentRef.current += chunk;
          setTree((prev) => ({
            ...prev,
            messageMap: patchMessageInTree(prev.messageMap, assistantMessageId, {
              content: streamingContentRef.current,
            }),
          }));
        },
        onComplete: (response) => {
          const finalContent = response.content || streamingContentRef.current;
          const actions = parseActions(finalContent);
          setTree((prev) => ({
            ...prev,
            messageMap: patchMessageInTree(prev.messageMap, assistantMessageId, {
              content: finalContent,
              isStreaming: false,
              modelDisplayName,
              actions: actions.length > 0 ? actions : undefined,
            }),
          }));
          setStreaming(false);
        },
        onError: (err) => {
          setTree((prev) => ({
            ...prev,
            messageMap: patchMessageInTree(prev.messageMap, assistantMessageId, {
              content: streamingContentRef.current || "",
              isStreaming: false,
              error: err.message,
            }),
          }));
          setStreaming(false);
          setError(err.message);
        },
      },
      signal,
    );
  } catch (err) {
    const errorMessage = err instanceof Error ? err.message : "Unknown error";
    setTree((prev) => ({
      ...prev,
      messageMap: patchMessageInTree(prev.messageMap, assistantMessageId, {
        content: streamingContentRef.current || "",
        isStreaming: false,
        error: errorMessage,
      }),
    }));
    setStreaming(false);
    setError(errorMessage);
  }
}
