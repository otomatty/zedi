/** PageRoom が、終えたセッションの接続を閉じるときのコード。権限の取り消し(4403)とは分ける。 */
const SESSION_ENDED_CLOSE_CODE = 4401;

interface CloseEmitter {
  on(name: "connection-close", handler: (event: { code: number }) => void): void;
  off(name: "connection-close", handler: (event: { code: number }) => void): void;
}

export function watchSessionEnded(provider: CloseEmitter, onEnded: () => void): () => void {
  const handler = (event: { code: number }) => {
    if (event.code === SESSION_ENDED_CLOSE_CODE) onEnded();
  };
  provider.on("connection-close", handler);
  return () => provider.off("connection-close", handler);
}
