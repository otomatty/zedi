import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";

interface HeaderActionsContextValue {
  leftSlot: HTMLElement | null;
  rightSlot: HTMLElement | null;
  setLeftSlot: (el: HTMLElement | null) => void;
  setRightSlot: (el: HTMLElement | null) => void;
}

const HeaderActionsContext = createContext<HeaderActionsContextValue | null>(null);

export function HeaderActionsProvider({ children }: { children: ReactNode }) {
  const [leftSlot, setLeftSlotState] = useState<HTMLElement | null>(null);
  const [rightSlot, setRightSlotState] = useState<HTMLElement | null>(null);

  const setLeftSlot = useCallback((el: HTMLElement | null) => setLeftSlotState(el), []);
  const setRightSlot = useCallback((el: HTMLElement | null) => setRightSlotState(el), []);

  // value をメモ化し、スロット要素が変わったときだけ参照を更新する。
  // Memoize so consumers only re-render when a slot element actually changes
  // (the setters are stable via useCallback).
  const value = useMemo<HeaderActionsContextValue>(
    () => ({
      leftSlot,
      rightSlot,
      setLeftSlot,
      setRightSlot,
    }),
    [leftSlot, rightSlot, setLeftSlot, setRightSlot],
  );

  return <HeaderActionsContext.Provider value={value}>{children}</HeaderActionsContext.Provider>;
}

// Provider 外では `null` を返す(呼び出し側は optional chain で使う)。
export function useHeaderActions(): HeaderActionsContextValue | null {
  return useContext(HeaderActionsContext);
}
