import type { MessageMap } from "@/types/aiChat";
import { getActivePath } from "@/lib/messageTree";

/** ユーザーメッセージが無いときは空文字を返す（UI 側で未設定ラベルを出す）。 */
export function generateConversationTitleFromTree(
  messageMap: MessageMap,
  activeLeafId: string | null,
): string {
  const path = getActivePath(messageMap, activeLeafId);
  const firstUserMsg = path.find((m) => m.role === "user");
  if (!firstUserMsg) return "";
  const text = firstUserMsg.content.slice(0, 50);
  return text.length < firstUserMsg.content.length ? `${text}...` : text;
}
