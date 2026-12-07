import { useState, useEffect, useCallback, useRef } from "react";
import { useDebouncedCallback } from "@/hooks/useDebouncedCallback";
import { isValidUrl } from "@/lib/webClipper";

interface UseWebClipperDialogStateOptions {
  clip: (url: string) => Promise<unknown>;
  reset: () => void;
}

/** 入力変更後 500ms のデバウンスで自動 clip し、ペースト時は即時に clip する。URL が空になる・変更されると reset を呼ぶ。 */
export function useWebClipperDialogState({ clip, reset }: UseWebClipperDialogStateOptions) {
  const [url, setUrl] = useState("");
  // エラー時に lastClippedUrlRef をクリアしてはいけない。クリアすると debounce の残りタイマーが
  // 500ms 後に unintended retry を行う。ユーザーは URL を編集するかダイアログを閉じて再試行する。
  // Do not clear lastClippedUrlRef on clip error; otherwise the debounce callback would retry 500ms later.
  // User retries by editing URL or reopening the dialog.
  const lastClippedUrlRef = useRef<string>("");

  const triggerAutoClip = useDebouncedCallback(
    useCallback(() => {
      const trimmed = url.trim();
      if (!trimmed || !isValidUrl(trimmed)) return;
      if (trimmed === lastClippedUrlRef.current) return;
      lastClippedUrlRef.current = trimmed;
      clip(trimmed);
    }, [url, clip]),
    500,
  );

  useEffect(() => {
    const normalizedUrl = url.trim();
    if (!normalizedUrl) {
      lastClippedUrlRef.current = "";
      reset();
    } else if (normalizedUrl !== lastClippedUrlRef.current) {
      reset();
    }
  }, [url, reset]);

  const resetDialogState = useCallback(() => {
    setUrl("");
    lastClippedUrlRef.current = "";
    reset();
  }, [reset]);

  const handlePaste = useCallback(
    (e: React.ClipboardEvent) => {
      const text = e.clipboardData.getData("text").trim();
      if (text && isValidUrl(text)) {
        e.preventDefault();
        setUrl(text);
        if (text !== lastClippedUrlRef.current) {
          lastClippedUrlRef.current = text;
          clip(text);
        }
      }
    },
    [clip],
  );

  useEffect(() => {
    triggerAutoClip();
  }, [url, triggerAutoClip]);

  const isCurrentUrlClipped = useCallback(() => {
    const trimmed = url.trim();
    return trimmed !== "" && trimmed === lastClippedUrlRef.current;
  }, [url]);

  return {
    url,
    setUrl,
    handlePaste,
    resetDialogState,
    isCurrentUrlClipped,
  };
}
