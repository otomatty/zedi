/** `body` に `null` を渡すと空のエラーペイロードを模せる。 */
export function jsonResponse(
  body: unknown,
  init: { status?: number; ok?: boolean } = {},
): Response {
  const status = init.status ?? 200;
  const ok = init.ok ?? (status >= 200 && status < 300);
  return new Response(JSON.stringify(body), { status, statusText: ok ? "OK" : "Error" });
}
