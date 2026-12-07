export interface AwarenessChange {
  added: number[];
  updated: number[];
  removed: number[];
}

// 自分のカーソルだけの変更では装飾を作り直さない。長文では毎キーの余計なトランザクションが重いため。
export function isRemoteAwarenessChange(change: AwarenessChange, localClientId: number): boolean {
  return [...change.added, ...change.updated, ...change.removed].some((id) => id !== localClientId);
}

export function createTrailingDebounce(
  fn: () => void,
  waitMs: number,
): { schedule(): void; flush(): void; cancel: () => void } {
  let timer: ReturnType<typeof setTimeout> | null = null;
  const cancel = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
  };
  return {
    schedule() {
      cancel();
      timer = setTimeout(() => {
        timer = null;
        fn();
      }, waitMs);
    },
    flush() {
      cancel();
      fn();
    },
    cancel,
  };
}
