import type { ChatTreeState } from "@/types/aiChat";

export const emptyTree: ChatTreeState = {
  messageMap: {},
  rootMessageId: null,
  activeLeafId: null,
};
