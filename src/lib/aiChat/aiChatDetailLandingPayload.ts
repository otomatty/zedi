import type { AIChatDetailLocationState } from "@/types/aiChat";
import { aiChatInitialPayloadStorageKey } from "@/constants/aiChatSidebar";

/** ランディングは router state と sessionStorage の両方に保存する（Strict Mode 対策）。 */
export function readPendingInitialPayload(
  conversationId: string,
  locationState: unknown,
): AIChatDetailLocationState | null {
  const fromState = locationState as AIChatDetailLocationState | null;
  if (fromState?.initialMessage?.trim()) {
    return fromState;
  }
  try {
    if (typeof sessionStorage === "undefined") return null;
    const raw = sessionStorage.getItem(aiChatInitialPayloadStorageKey(conversationId));
    if (!raw) return null;
    const parsed = JSON.parse(raw) as AIChatDetailLocationState;
    if (parsed?.initialMessage?.trim()) return parsed;
  } catch {
    // ignore
  }
  return null;
}

export function clearPendingInitialPayload(conversationId: string): void {
  try {
    if (typeof sessionStorage !== "undefined") {
      sessionStorage.removeItem(aiChatInitialPayloadStorageKey(conversationId));
    }
  } catch {
    // ignore
  }
}

export function hasPendingLandingPayload(conversationId: string, locationState: unknown): boolean {
  return Boolean(readPendingInitialPayload(conversationId, locationState)?.initialMessage?.trim());
}
