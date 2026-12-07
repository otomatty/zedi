import { InputRule, Mark, markPasteRule, mergeAttributes } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { TAG_NAME_CHAR_CLASS } from "@zedi/shared/tagCharacterClass";
import { tagSuggestionPluginKey } from "./tagSuggestionPlugin";

/**
 * キャプチャグループを使わない。`markPasteRule` は最後のキャプチャにだけマークを付け外側を削除するため、
 * 先頭の `#` をマークに含めるには `match[0]` 全体を対象にする。タグ名は {@link extractTagName} で取り出す。
 * 文字クラスは `@zedi/shared` と共有し、サーバ側 `VALID_TAG_NAME_REGEX` とドリフトさせない。
 * 数字のみ・6/8 桁 hex の除外は `getAttributes` の {@link isExcludedTagName} で行う。
 */
export const TAG_PASTE_REGEX = new RegExp(`(?<![\\w/#])#[${TAG_NAME_CHAR_CLASS}]+`, "g");

/**
 * 唯一のキャプチャ `match[1]` が `#name` 本体。先頭境界と終端文字はキャプチャに含めず、
 * ハンドラが `match[1]` の範囲だけにマークを付けて終端文字を残す（`markInputRule` は終端文字を削除する）。
 * Tiptap 3.33 では Enter の入力規則に改行が未挿入のため、文書に終端文字がないときだけ補う。
 */
export const TAG_INPUT_REGEX = new RegExp(
  `(?:^|[^\\w/#])(#[${TAG_NAME_CHAR_CLASS}]+)[^${TAG_NAME_CHAR_CLASS}]$`,
);

const TAG_NAME_REGEX = new RegExp(`^#([${TAG_NAME_CHAR_CLASS}]+)`);

const PURE_HEX_REGEX = /^[0-9A-Fa-f]+$/;

export function extractTagName(fullMatch: string): string | null {
  const m = fullMatch.match(TAG_NAME_REGEX);
  const name = (m?.[1] ?? "").trim();
  return name || null;
}

/** 空・数字のみ・6/8 桁の純 hex（CSS カラーコード）を除外する。 */
export function isExcludedTagName(name: string): boolean {
  const trimmed = name.trim();
  if (!trimmed) return true;
  if (/^\d+$/.test(trimmed)) return true;
  if ((trimmed.length === 6 || trimmed.length === 8) && PURE_HEX_REGEX.test(trimmed)) {
    return true;
  }
  return false;
}

export interface TagOptions {
  HTMLAttributes: Record<string, unknown>;
  onTagClick?: (name: string) => void;
}

// Tag status types (mirror WikiLink for data-model parity):
// - exists=true: Links to an existing page named after the tag
// - exists=false, referenced=true: No page yet, but the same tag is used elsewhere
// - exists=false, referenced=false: Brand-new tag, ghost-only

/** データモデルは WikiLink と共有し、`links` / `ghost_links` 同期時に `linkType = 'tag'` として扱う（issue #725）。 */
export const Tag = Mark.create<TagOptions>({
  name: "tag",

  priority: 1000,

  // 他のマーク（コード・インラインコード）と重複させない。コード内の `#` は
  // タグとして扱わないという除外要件を実装レベルでも担保する。
  // Exclude mixing with code marks so `#` inside inline code is never a tag.
  excludes: "code",

  addOptions() {
    return {
      HTMLAttributes: {},
      onTagClick: undefined,
    };
  },

  addAttributes() {
    return {
      name: {
        default: null,
        parseHTML: (element) => element.getAttribute("data-name"),
        renderHTML: (attributes) => ({
          "data-name": attributes.name,
        }),
      },
      exists: {
        default: true,
        parseHTML: (element) => element.getAttribute("data-exists") === "true",
        renderHTML: (attributes) => ({
          "data-exists": String(attributes.exists),
        }),
      },
      referenced: {
        default: false,
        parseHTML: (element) => element.getAttribute("data-referenced") === "true",
        renderHTML: (attributes) => ({
          "data-referenced": String(attributes.referenced),
        }),
      },
      /** `null`（未解決・旧データ）のときリネーム伝播は名前文字列にフォールバックする（issue #737）。 */
      targetId: {
        default: null,
        parseHTML: (element) => {
          const raw = element.getAttribute("data-target-id");
          if (typeof raw !== "string") return null;
          const normalized = raw.trim();
          return normalized.length > 0 ? normalized : null;
        },
        renderHTML: (attributes) => {
          const value = attributes.targetId;
          if (typeof value !== "string" || value.length === 0) {
            return {};
          }
          return { "data-target-id": value };
        },
      },
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-tag]",
      },
    ];
  },

  renderHTML({ HTMLAttributes }) {
    const exists =
      HTMLAttributes["data-exists"] === "true" || HTMLAttributes["data-exists"] === true;
    const referenced =
      HTMLAttributes["data-referenced"] === "true" || HTMLAttributes["data-referenced"] === true;

    // Determine CSS class based on link status (mirrors WikiLink classes with
    // `tag-*` prefix so visual states stay consistent across both mark types).
    // WikiLink と視覚状態を揃えるため、`tag-*` プレフィックスで同じ 3 状態を
    // 区別する。
    let className = "tag";
    if (!exists) {
      className = referenced ? "tag-referenced" : "tag-ghost";
    }

    return [
      "span",
      mergeAttributes(this.options.HTMLAttributes, HTMLAttributes, {
        "data-tag": "",
        class: className,
      }),
      0,
    ];
  },

  addPasteRules() {
    return [
      markPasteRule({
        find: TAG_PASTE_REGEX,
        type: this.type,
        getAttributes: (match) => {
          // `match[0]` は `#name` 全体。ここからタグ名のみを取り出し、除外
          // ルールに該当するものはマーク付与を中止する。キャプチャグループを
          // 使わないのは `markPasteRule` が最後のキャプチャだけをマーク範囲に
          // するため（先頭 `#` が外れないように全一致を対象にする）。
          // `match[0]` is the full `#name` literal. Extract the name (stripping
          // the leading `#`) and reject when it hits an exclusion rule.
          const name = extractTagName(match[0] ?? "");
          if (!name || isExcludedTagName(name)) return false;
          return { name, exists: false, referenced: false, targetId: null };
        },
      }),
    ];
  },

  addInputRules(): InputRule[] {
    // `this.type` を外側で捕捉し、ハンドラは PURE な関数として閉じ込める。
    // Capture `this.type` outside the handler so the rule stays a pure closure.
    const markType = this.type;

    return [
      new InputRule({
        find: TAG_INPUT_REGEX,
        handler: ({ state, range, match }): null | undefined => {
          const tagText = match[1];
          const fullMatch = match[0];
          if (!tagText || !fullMatch) return null;

          // タグサジェスト (`TagSuggestionPlugin`, issue #767 Phase 2) が
          // open の間は入力規則を発火させない。確定操作はサジェスト側が
          // `tag` Mark の挿入を担当するため、ここで二重にマーク化すると
          // `exists` / `targetId` 等の解決済み属性を上書きしてしまう。
          // Esc でサジェストを閉じた後の空白終端は inactive 状態になるので
          // 通常どおり入力規則経路でマーク化される（フォールバック契約）。
          //
          // While the tag suggestion popover is open (`TagSuggestionPlugin`,
          // issue #767 Phase 2) the input rule must defer: confirming via the
          // popover applies the mark with resolved `exists` / `targetId`,
          // and re-running the input rule here would clobber those attrs
          // with default values. After Esc the suggestion is inactive, so
          // typing a terminator falls through to the input-rule path — the
          // documented Esc-then-terminator fallback.
          const suggestionState = tagSuggestionPluginKey.getState(state);
          if (suggestionState?.active) return null;

          // Re-use the same exclusion contract as the paste rule so typed and
          // pasted input share their reject reasons (numeric-only / 6/8-hex).
          // 貼り付け規則と同じ除外ルールに合わせる（数字のみ・6/8 桁 hex）。
          const name = extractTagName(tagText);
          if (!name || isExcludedTagName(name)) return null;

          // Compute the document range of the `#name` portion: the regex may
          // include a non-capturing leading boundary (`[^\w/#]`) and a trailing
          // terminator (whitespace or punctuation), neither of which should be
          // marked. Code-mark neighbourhoods are filtered upstream by the
          // input-rule runner (it short-circuits on `mark.type.spec.code`), so
          // the `excludes: "code"` invariant requires no extra guard here.
          // `#name` 本体の文書内範囲を算出する。先頭境界（非単語文字）と
          // 末尾の終端文字はマーク範囲に含めない。コードマーク内では Tiptap の
          // 入力規則ランナー側で短絡されるためここで追加チェックは不要。
          const tagOffsetInMatch = fullMatch.indexOf(tagText);
          const tagStart = range.from + tagOffsetInMatch;
          const tagEnd = tagStart + tagText.length;

          // 通常入力は終端文字の挿入後、Enter は改行の挿入前にここへ来る。
          // Ordinary typing arrives after insertion; Enter arrives before its newline.
          const typedTerminator = fullMatch.slice(tagOffsetInMatch + tagText.length);

          // 注: `state.tr` は呼び出すたびに新しい Transaction を返すゲッター。
          // Tiptap が `state` をラップして `tr` が同一インスタンスを返すように
          // しているため、destructure して取り出した `tr` への変更が一括で
          // ディスパッチされる。
          // `state.tr` is a getter; Tiptap proxies `state` so accesses share a
          // single `tr` instance which is then dispatched after the handler.
          const { tr } = state;
          if (
            typedTerminator.length > 0 &&
            state.doc.textBetween(range.to - typedTerminator.length, range.to) !== typedTerminator
          ) {
            tr.insertText(typedTerminator, range.to);
          }
          tr.addMark(
            tagStart,
            tagEnd,
            markType.create({ name, exists: false, referenced: false, targetId: null }),
          );
          tr.removeStoredMark(markType);
        },
      }),
    ];
  },

  addProseMirrorPlugins() {
    const { onTagClick } = this.options;

    return [
      new Plugin({
        key: new PluginKey("tagClick"),
        props: {
          handleClick: (_view, _pos, event) => {
            if (!onTagClick) return false;

            // `event.target` は `EventTarget | null` でありテキストノード等
            // `Element` 以外も取り得るため、`closest` 呼び出し前にガードする。
            // `event.target` may not be an `Element`; guard before `closest`.
            if (!(event.target instanceof Element)) return false;

            // Check if clicked on a tag element
            const tagElement = event.target.closest("[data-tag]") as HTMLElement | null;
            if (!tagElement) return false;

            const name = tagElement.getAttribute("data-name");

            if (name) {
              event.preventDefault();
              event.stopPropagation();
              onTagClick(name);
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});
