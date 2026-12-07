import { Extension } from "@tiptap/core";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";
import { TAG_NAME_CHAR_CLASS } from "@zedi/shared/tagCharacterClass";
import { isExcludedTagName } from "./TagExtension";

export interface TagSuggestionState {
  active: boolean;
  query: string;
  range: { from: number; to: number } | null;
  decorations: DecorationSet;
}

export const tagSuggestionPluginKey = new PluginKey<TagSuggestionState>("tagSuggestion");

export interface TagSuggestionOptions {
  onStateChange?: (state: TagSuggestionState) => void;
}

/** 入力規則・貼り付け規則と同じ境界条件（`abc#tec`、`/page#anchor`、`##` では起動しない）。カーソル直前のテキスト末尾にある `#name` だけにマッチする。 */
const TAG_QUERY_REGEX = new RegExp(`(?:^|[^\\w/#])#([${TAG_NAME_CHAR_CLASS}]*)$`);

/** Tag マークは `excludes: "code"` のため、インラインコード内ではサジェストを出さない。 */
function isInsideInlineCode(
  $from: import("@tiptap/pm/model").ResolvedPos,
  schemaMarks: Record<string, import("@tiptap/pm/model").MarkType>,
): boolean {
  const codeMark = schemaMarks.code;
  if (!codeMark) return false;
  // `marks()` returns the marks active at the cursor. `isInSet` handles the
  // empty-cursor case (no stored marks) by returning the literal mark or
  // null; both mean "no code mark".
  // `marks()` はカーソル位置に作用するマーク列を返す。`isInSet` は空カーソル
  // 時にも安全に動き、null/値を返す。
  return Boolean(codeMark.isInSet($from.marks()));
}

/** `TagExtension` の入力規則との二重マーク化を避けるため、`TagExtension` 側が本プラグインの active を見て発火を抑止する。Esc で閉じた後は入力規則側でマーク化される（フォールバック）。 */
export const TagSuggestionPlugin = Extension.create<TagSuggestionOptions>({
  name: "tagSuggestion",

  addOptions() {
    return {
      onStateChange: undefined,
    };
  },

  addProseMirrorPlugins() {
    const { onStateChange } = this.options;

    return [
      new Plugin<TagSuggestionState>({
        key: tagSuggestionPluginKey,

        state: {
          init() {
            return {
              active: false,
              query: "",
              range: null,
              decorations: DecorationSet.empty,
            };
          },

          apply(tr, prev, _oldState, newState) {
            const meta = tr.getMeta(tagSuggestionPluginKey);

            // Handle explicit close (Esc, suggestion confirm, etc.)
            // 明示的なクローズ（Esc、確定後のリセットなど）。
            if (meta?.close) {
              const nextState: TagSuggestionState = {
                active: false,
                query: "",
                range: null,
                decorations: DecorationSet.empty,
              };
              onStateChange?.(nextState);
              return nextState;
            }

            const { selection, schema } = newState;
            const { $from } = selection;

            // Range selections do not represent a typing caret, so collapse to
            // inactive (matches WikiLink/Slash plugin behaviour). 範囲選択中は
            // タイピングではないので非アクティブに倒す（WikiLink / Slash と同じ）。
            if (!selection.empty) {
              if (prev.active) {
                const nextState: TagSuggestionState = {
                  active: false,
                  query: "",
                  range: null,
                  decorations: DecorationSet.empty,
                };
                onStateChange?.(nextState);
                return nextState;
              }
              return prev;
            }

            // Code-block / inline-code suppression. タグマーク自体が
            // `excludes: "code"` のためコード周辺ではサジェストを出さない。
            // Inside code blocks / inline code the Tag mark cannot be applied
            // (`excludes: "code"`), so the popover is hidden too.
            if ($from.parent.type.spec.code || isInsideInlineCode($from, schema.marks)) {
              if (prev.active) {
                const nextState: TagSuggestionState = {
                  active: false,
                  query: "",
                  range: null,
                  decorations: DecorationSet.empty,
                };
                onStateChange?.(nextState);
                return nextState;
              }
              return prev;
            }

            // ￼ = ProseMirror's object replacement char for non-text nodes.
            // `￼` は ProseMirror が非テキストノードを 1 文字で置く位置合わせ用。
            const textBefore = $from.parent.textBetween(0, $from.parentOffset, null, "￼");
            const match = textBefore.match(TAG_QUERY_REGEX);

            if (match) {
              const query = match[1];

              // Mirror the input/paste rule's `isExcludedTagName` so we don't
              // surface the popover for values the rule would silently reject
              // (numeric-only, 6/8-char hex). Empty query is allowed — typing
              // `#` alone still opens the menu.
              // 入力規則 / 貼り付け規則の `isExcludedTagName` と同じ除外を適用し、
              // 規則側がリジェクトする値（数字のみ・6/8 桁 hex）でポップアップを
              // 出さない。空クエリ（`#` のみ）は許容してメニュー表示を開始する。
              if (query.length > 0 && isExcludedTagName(query)) {
                if (prev.active) {
                  const nextState: TagSuggestionState = {
                    active: false,
                    query: "",
                    range: null,
                    decorations: DecorationSet.empty,
                  };
                  onStateChange?.(nextState);
                  return nextState;
                }
                return prev;
              }

              // `#name` のドキュメント内範囲。境界文字（先頭 1 文字）はキャプチャに
              // 含まれないので、`from` は単純に「#」位置 = `$from.pos - 1 - query.length`。
              // The boundary char (if any) is non-capturing, so `from` is the
              // position of `#`, computed without inspecting `match[0].length`.
              const from = $from.pos - 1 - query.length;
              const to = $from.pos;

              const decorations = DecorationSet.create(newState.doc, [
                Decoration.inline(from, to, {
                  class: "tag-typing",
                }),
              ]);

              const nextState: TagSuggestionState = {
                active: true,
                query,
                range: { from, to },
                decorations,
              };

              onStateChange?.(nextState);
              return nextState;
            }

            // No match — collapse to inactive if previously open.
            // マッチしないので前回開いていたら閉じる。
            if (prev.active) {
              const nextState: TagSuggestionState = {
                active: false,
                query: "",
                range: null,
                decorations: DecorationSet.empty,
              };
              onStateChange?.(nextState);
              return nextState;
            }

            return prev;
          },
        },

        props: {
          decorations(state) {
            return this.getState(state)?.decorations ?? DecorationSet.empty;
          },

          handleKeyDown(view: EditorView, event: KeyboardEvent) {
            const pluginState = tagSuggestionPluginKey.getState(view.state);

            if (!pluginState?.active) {
              return false;
            }

            // Close on Escape — the React popover handles arrow keys / Enter /
            // Tab via its imperative ref, so we only own the lifecycle event
            // that hides the menu without inserting anything.
            // Esc は閉じるだけ。矢印 / Enter / Tab は React 側のハンドルで処理する。
            if (event.key === "Escape") {
              view.dispatch(view.state.tr.setMeta(tagSuggestionPluginKey, { close: true }));
              return true;
            }

            return false;
          },
        },
      }),
    ];
  },
});
