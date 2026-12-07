import type { Editor } from "@tiptap/core";

export interface SlashSuggestionMenuProps {
  editor: Editor;
  query: string;
  range: { from: number; to: number };
  onClose: () => void;
}
