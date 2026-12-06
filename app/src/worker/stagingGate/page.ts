/** Form endpoint for the staging gate. / 門番のフォーム送信先。 */
export const GATE_PATH = "/__staging-gate";

/**
 * Render a self-contained passphrase form.
 * 外部リソースを使わない合言葉フォームを描画する。
 */
export function renderGatePage(next: string, incorrect: boolean): string {
  const escapedNext = next
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");

  return `<!doctype html>
<html lang="ja">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="robots" content="noindex">
  <title>ステージングへのアクセス / Staging access</title>
</head>
<body>
  <main>
    <h1>ステージングへのアクセス / <span lang="en">Staging access</span></h1>
    ${incorrect ? '<p role="alert">合言葉が違います。 / <span lang="en">Incorrect passphrase.</span></p>' : ""}
    <form method="post" action="${GATE_PATH}">
      <label>合言葉 / <span lang="en">Passphrase</span> <input type="password" name="passphrase" autocomplete="current-password" autofocus required></label>
      <input type="hidden" name="next" value="${escapedNext}">
      <button type="submit">進む / <span lang="en">Continue</span></button>
    </form>
  </main>
</body>
</html>`;
}
