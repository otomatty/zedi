import type { MutableRefObject } from "react";
import type { Editor } from "@tiptap/core";
import { useImageUploadManager } from "./useImageUploadManager";
import type { useTiptapEditorStorageFeatures } from "./useTiptapEditorStorage";
import type { TiptapEditorProps } from "./types";

export function useImageUploadController(args: {
  editorRef: MutableRefObject<Editor | null>;
  onChange: TiptapEditorProps["onChange"];
  isReadOnly: boolean;
  isStorageConfigured: boolean;
  isStorageLoading: boolean;
  storageSettings: ReturnType<typeof useTiptapEditorStorageFeatures>["storageSettings"];
  toast: ReturnType<typeof useTiptapEditorStorageFeatures>["toast"];
  openStorageSetupDialog: () => void;
  lastSelectionRef: MutableRefObject<{ from: number; to: number } | null>;
}) {
  return useImageUploadManager({
    editorRef: args.editorRef,
    onChange: args.onChange,
    isReadOnly: args.isReadOnly,
    isStorageConfigured: args.isStorageConfigured,
    isStorageLoading: args.isStorageLoading,
    storageSettings: args.storageSettings,
    toast: args.toast,
    onRequestStorageSetup: args.openStorageSetupDialog,
    lastSelectionRef: args.lastSelectionRef,
  });
}
