/** PageRoom が、終えたセッションの接続を閉じるときのコード。権限の取り消し(4403)とは分ける。 */
const SESSION_ENDED_CLOSE_CODE = 4401;

interface CloseEmitter {
  on(name: "connection-close", handler: (event: { code: number }) => void): void;
  off(name: "connection-close", handler: (event: { code: number }) => void): void;
}

export function watchSessionEnded(
  provider: CloseEmitter,
  onEnded: () => void,
  onOtherClose?: () => void,
): () => void {
  const handler = (event: { code: number }) => {
    if (event.code === SESSION_ENDED_CLOSE_CODE) onEnded();
    else onOtherClose?.();
  };
  provider.on("connection-close", handler);
  return () => provider.off("connection-close", handler);
}

// 再接続のたびに /api/me を叩かないための間引き。オフライン中は走らせず、間隔も消費しない。
export function createSpacedRunner(
  run: () => void,
  intervalMs: number,
  now: () => number = Date.now,
  canRun: () => boolean = () => true,
): () => void {
  let last: number | null = null;
  return () => {
    if (!canRun()) return;
    const t = now();
    if (last !== null && t - last < intervalMs) return;
    last = t;
    run();
  };
}
