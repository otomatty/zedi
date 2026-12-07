import { useCallback, useEffect, useRef, useState } from "hono/jsx/dom";

export const TOAST_DURATION_MS = 6_000;

export function useToast(): { messages: readonly string[]; show: (messages: string[]) => void } {
  const [messages, setMessages] = useState<readonly string[]>([]);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);
  const show = useCallback((next: string[]) => {
    clearTimeout(timerRef.current);
    setMessages(next);
    timerRef.current = setTimeout(() => setMessages([]), TOAST_DURATION_MS);
  }, []);
  return { messages, show };
}
