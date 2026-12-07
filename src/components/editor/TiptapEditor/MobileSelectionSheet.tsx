import React, { useCallback } from "react";
import type { Editor } from "@tiptap/core";
import { Bold, Italic, Strikethrough, Code, Link2, Link2Off } from "lucide-react";
import { useVirtualKeyboardOffset } from "@/hooks/useVirtualKeyboardOffset";
import { BubbleMenuButton } from "./BubbleMenuButton";
import { useBubbleMenuWikiLink } from "./useBubbleMenuWikiLink";
import { useMobileSelectionVisible } from "./useMobileSelectionVisible";

export interface MobileSelectionSheetProps {
  editor: Editor | null;
  /** WikiLink 変換時の referenced 判定と自己参照の除外に使う。 */
  pageId?: string;
}

/**
 * デスクトップの EditorBubbleMenu は仮想キーボードと干渉するため、モバイルでは代わりにこのシートを使う（issue #924 §2 / #929）。
 * 表示条件は EditorBubbleMenu の shouldShow と同一（useMobileSelectionVisible に委譲）。
 */
export const MobileSelectionSheet: React.FC<MobileSelectionSheetProps> = ({ editor, pageId }) => {
  const visible = useMobileSelectionVisible(editor);
  const keyboardOffset = useVirtualKeyboardOffset(visible);
  const { isWikiLinkSelection, convertToWikiLink, unsetWikiLink, isConverting } =
    useBubbleMenuWikiLink({ editor, pageId });

  const toggleBold = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().toggleBold().run();
  }, [editor]);

  const toggleItalic = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().toggleItalic().run();
  }, [editor]);

  const toggleStrike = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().toggleStrike().run();
  }, [editor]);

  const toggleCode = useCallback(() => {
    if (!editor) return;
    editor.chain().focus().toggleCode().run();
  }, [editor]);

  if (!editor || !visible) return null;

  // キーボードが出ているときは safe-area 余白は不要（キーボードが既に
  // その領域を占有しているため）。0.25rem だけ視覚的なすき間を確保。
  // When the keyboard is up, the safe-area padding is hidden behind the
  // keyboard anyway; collapse it to a small gap to keep the sheet pinned
  // to the keyboard's top edge.
  const isKeyboardOpen = keyboardOffset > 0;
  const bottomStyle = isKeyboardOpen ? `${keyboardOffset}px` : undefined;
  const paddingBottomStyle = isKeyboardOpen
    ? "0.25rem"
    : "calc(env(safe-area-inset-bottom) + var(--app-bottom-nav-height, 0px) + 0.25rem)";

  return (
    <div
      data-testid="mobile-selection-sheet"
      role="toolbar"
      aria-label="モバイル選択シート"
      className="border-border bg-popover fixed inset-x-0 z-40 flex items-center justify-center gap-1 border-t px-2 pt-1 shadow-[0_-4px_12px_rgba(0,0,0,0.08)]"
      style={{
        bottom: bottomStyle,
        paddingBottom: paddingBottomStyle,
      }}
    >
      <BubbleMenuButton
        onClick={toggleBold}
        isActive={editor.isActive("bold")}
        aria-label="Bold"
        title="Bold"
      >
        <Bold className="h-5 w-5" />
      </BubbleMenuButton>

      <BubbleMenuButton
        onClick={toggleItalic}
        isActive={editor.isActive("italic")}
        aria-label="Italic"
        title="Italic"
      >
        <Italic className="h-5 w-5" />
      </BubbleMenuButton>

      <BubbleMenuButton
        onClick={toggleStrike}
        isActive={editor.isActive("strike")}
        aria-label="Strike"
        title="Strike"
      >
        <Strikethrough className="h-5 w-5" />
      </BubbleMenuButton>

      <BubbleMenuButton
        onClick={toggleCode}
        isActive={editor.isActive("code")}
        aria-label="Code"
        title="Inline code"
      >
        <Code className="h-5 w-5" />
      </BubbleMenuButton>

      <div className="bg-border mx-1 h-5 w-px" />

      {isWikiLinkSelection ? (
        <BubbleMenuButton
          onClick={unsetWikiLink}
          isActive
          aria-label="Unset Wiki Link"
          title="Unset Wiki Link"
        >
          <Link2Off className="h-5 w-5" />
        </BubbleMenuButton>
      ) : (
        <BubbleMenuButton
          onClick={convertToWikiLink}
          isActive={false}
          disabled={isConverting}
          aria-label="Wiki Link"
          title="Convert to Wiki Link"
        >
          <Link2 className="h-5 w-5" />
        </BubbleMenuButton>
      )}
    </div>
  );
};

export default MobileSelectionSheet;
