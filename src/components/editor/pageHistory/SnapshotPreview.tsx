import React, { useEffect, useMemo } from "react";
import { useEditor, EditorContent } from "@tiptap/react";
import * as Y from "yjs";
import { yXmlFragmentToTiptapJson } from "@/lib/ydoc/yDocToTiptapJson";
import { createSnapshotPreviewExtensions } from "../TiptapEditor/editorConfig";

interface SnapshotPreviewProps {
  ydocState: string;
  className?: string;
}

export const SnapshotPreview: React.FC<SnapshotPreviewProps> = ({ ydocState, className }) => {
  const content = useMemo(() => {
    try {
      const doc = new Y.Doc();
      const binary = Uint8Array.from(atob(ydocState), (c) => c.charCodeAt(0));
      Y.applyUpdate(doc, binary);

      const xmlFragment = doc.getXmlFragment("default");
      return yXmlFragmentToTiptapJson(xmlFragment);
    } catch {
      return null;
    }
  }, [ydocState]);

  const editor = useEditor({
    extensions: createSnapshotPreviewExtensions(),
    editable: false,
    content: content ?? undefined,
  });

  useEffect(() => {
    if (editor && content) {
      editor.commands.setContent(content);
    }
  }, [editor, content]);

  return (
    <div className={className}>
      <EditorContent editor={editor} className="prose dark:prose-invert max-w-none text-sm" />
    </div>
  );
};
