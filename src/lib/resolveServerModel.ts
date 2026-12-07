import type { AIModel } from "@/types/ai";

export type ResolvePreferredServerModelOptions = {
  currentId?: string | null;
  savedModelId?: string | null;
  systemDefaultModelId?: string | null;
};

export function resolvePreferredServerModel(
  available: AIModel[],
  options: ResolvePreferredServerModelOptions,
): AIModel | undefined {
  if (available.length === 0) return undefined;

  const { currentId, savedModelId, systemDefaultModelId } = options;

  if (currentId) {
    const matched = available.find((m) => m.id === currentId);
    if (matched) return matched;
  }

  if (savedModelId) {
    const matched = available.find((m) => m.id === savedModelId);
    if (matched) return matched;
  }

  if (systemDefaultModelId) {
    const matched = available.find((m) => m.id === systemDefaultModelId);
    if (matched) return matched;
  }

  return available[0];
}

export function resolveServerInitialSelection(
  available: AIModel[],
  current: { id: string } | null,
  savedModelId: string | undefined,
  systemDefaultModelId: string | null | undefined,
): AIModel | undefined {
  if (available.length === 0) return undefined;
  if (current && available.some((m) => m.id === current.id)) return undefined;
  return resolvePreferredServerModel(available, {
    savedModelId,
    systemDefaultModelId,
  });
}
