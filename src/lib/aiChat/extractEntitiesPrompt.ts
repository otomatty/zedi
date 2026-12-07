export interface ExtractedEntity {
  title: string;
  summary: string;
  isNew: boolean;
}

export function buildExtractEntitiesPrompt(
  conversationText: string,
  existingTitles: string[],
): string {
  const titlesBlock =
    existingTitles.length > 0 ? existingTitles.map((t) => `- ${t}`).join("\n") : "(none)";

  return `あなたは知識整理のアシスタントです。以下のチャット会話から、Wiki ページとして残す価値のある**エンティティ**（概念・人物・技術・出来事など）を抽出してください。

## 会話ログ
<conversation>
${conversationText}
</conversation>

## 既存ページタイトル（isNew 判定に使用）
${titlesBlock}

## 出力形式
以下の JSON 配列のみを出力してください。マークダウンやコードフェンスは不要です。

[
  { "title": "エンティティ名", "summary": "1行の説明", "isNew": true },
  ...
]

## ルール
- 最大 5 件まで。重要度順で並べる。
- 一般的すぎるもの（「プログラミング」「AI」など）は避ける。
- 既存タイトルに完全一致するものは isNew: false にする。
- title は百科事典の見出しとして適切な短い名詞句にする。`;
}

export function parseExtractedEntities(raw: string): ExtractedEntity[] {
  // Strip optional markdown fences
  const cleaned = raw
    .replace(/^```(?:json)?\s*/m, "")
    .replace(/\s*```\s*$/m, "")
    .trim();

  // Find the JSON array
  const start = cleaned.indexOf("[");
  const end = cleaned.lastIndexOf("]");
  if (start === -1 || end === -1 || end <= start) {
    throw new Error("No JSON array found in LLM response");
  }

  const arr = JSON.parse(cleaned.slice(start, end + 1)) as unknown[];

  return arr
    .filter(
      (item): item is { title: string; summary: string; isNew: boolean } =>
        typeof item === "object" &&
        item !== null &&
        typeof (item as Record<string, unknown>).title === "string" &&
        typeof (item as Record<string, unknown>).summary === "string",
    )
    .map((item) => ({
      title: item.title.trim(),
      summary: item.summary.trim(),
      isNew: item.isNew !== false,
    }))
    .slice(0, 5);
}
