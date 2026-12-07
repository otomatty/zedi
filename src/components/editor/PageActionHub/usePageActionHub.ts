import { useCallback, useState } from "react";
import type { PageActionView } from "./types";

export function usePageActionHub() {
  const [isOpen, setIsOpen] = useState(false);
  const [view, setView] = useState<PageActionView>({ kind: "list" });

  const open = useCallback(() => {
    setView({ kind: "list" });
    setIsOpen(true);
  }, []);

  const close = useCallback(() => {
    setIsOpen(false);
    setView({ kind: "list" });
  }, []);

  const selectAction = useCallback((actionId: string) => {
    setView({ kind: "detail", actionId });
  }, []);

  const backToList = useCallback(() => {
    setView({ kind: "list" });
  }, []);

  const handleOpenChange = useCallback((next: boolean) => {
    setIsOpen(next);
    if (!next) setView({ kind: "list" });
  }, []);

  return {
    isOpen,
    view,
    open,
    close,
    selectAction,
    backToList,
    handleOpenChange,
  };
}
