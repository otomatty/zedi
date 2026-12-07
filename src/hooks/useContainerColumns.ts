import { useCallback, useLayoutEffect, useRef, useState } from "react";

const WIDTH_2 = 360;
const WIDTH_3 = 520;
const WIDTH_4 = 680;
const WIDTH_5 = 880;

export function widthToColumns(width: number): 2 | 3 | 4 | 5 | 6 {
  if (width < WIDTH_2) return 2;
  if (width < WIDTH_3) return 3;
  if (width < WIDTH_4) return 4;
  if (width < WIDTH_5) return 5;
  return 6;
}

export function useContainerColumns(): {
  ref: React.RefObject<HTMLDivElement | null>;
  columns: 2 | 3 | 4 | 5 | 6;
} {
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<2 | 3 | 4 | 5 | 6>(2);

  const updateColumns = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.getBoundingClientRect().width;
    setColumns(widthToColumns(w));
  }, []);

  useLayoutEffect(() => {
    updateColumns();
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(updateColumns);
    ro.observe(el);
    return () => ro.disconnect();
  }, [updateColumns]);

  return { ref, columns };
}
