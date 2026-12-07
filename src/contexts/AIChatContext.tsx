import { createContext, useRef, useContext, useState, useMemo, type ReactNode } from "react";
import { PageContext } from "../types/aiChat";

interface AIChatContextValue {
  pageContext: PageContext | null;
  setPageContext: (ctx: PageContext | null) => void;
  contentAppendHandlerRef: React.MutableRefObject<((nextContent: string) => void) | null>;
  insertAtCursorRef: React.MutableRefObject<((markdown: string) => boolean) | null>;
}

const AIChatContext = createContext<AIChatContextValue | undefined>(undefined);

export function AIChatProvider({ children }: { children: ReactNode }) {
  const [pageContext, setPageContext] = useState<PageContext | null>(null);
  const contentAppendHandlerRef = useRef<((nextContent: string) => void) | null>(null);
  const insertAtCursorRef = useRef<((markdown: string) => boolean) | null>(null);

  // value をメモ化し、pageContext が変わったときだけ参照を更新する。
  // Memoize the context value so descendants only re-render when pageContext
  // actually changes (refs and setPageContext are stable across renders).
  const value = useMemo<AIChatContextValue>(
    () => ({
      pageContext,
      setPageContext,
      contentAppendHandlerRef,
      insertAtCursorRef,
    }),
    [pageContext],
  );

  return <AIChatContext.Provider value={value}>{children}</AIChatContext.Provider>;
}

export function useAIChatContext() {
  const context = useContext(AIChatContext);
  if (context === undefined) {
    throw new Error("useAIChatContext must be used within an AIChatProvider");
  }
  return context;
}
