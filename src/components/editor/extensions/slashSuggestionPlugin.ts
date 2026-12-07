import { Extension } from "@tiptap/core";
import type { MarkType, ResolvedPos } from "@tiptap/pm/model";
import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";

export interface SlashSuggestionState {
  active: boolean;
  query: string;
  range: { from: number; to: number } | null;
  decorations: DecorationSet;
}

export const slashSuggestionPluginKey = new PluginKey<SlashSuggestionState>("slashSuggestion");

export interface SlashSuggestionOptions {
  onStateChange?: (state: SlashSuggestionState) => void;
}

function isInsideInlineCode($from: ResolvedPos, schemaMarks: Record<string, MarkType>): boolean {
  const codeMark = schemaMarks.code;
  if (!codeMark) return false;
  return Boolean(codeMark.isInSet($from.marks()));
}

/** インライン `code` マーク・`code_block` 内では起動しない（`/analyze` のようにスラッシュをテキストとして書くための逃げ道）。 */
export const SlashSuggestionPlugin = Extension.create<SlashSuggestionOptions>({
  name: "slashSuggestion",

  addOptions() {
    return {
      onStateChange: undefined,
    };
  },

  addProseMirrorPlugins() {
    const { onStateChange } = this.options;

    return [
      new Plugin<SlashSuggestionState>({
        key: slashSuggestionPluginKey,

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
            const meta = tr.getMeta(slashSuggestionPluginKey);

            // Handle explicit close
            if (meta?.close) {
              const nextState: SlashSuggestionState = {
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

            // Only activate on cursor (not range) selections
            if (!selection.empty) {
              if (prev.active) {
                const nextState: SlashSuggestionState = {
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

            // Suppress inside code blocks / inline code so `/token` stays literal text.
            // `textBetween` strips marks; without this check `/run` inside `` `…` `` would still match (^|\s)/.
            // コードブロック・インラインコード内では抑止。マーク無視でマッチしてしまうのを防ぐ。
            if ($from.parent.type.spec.code || isInsideInlineCode($from, schema.marks)) {
              if (prev.active) {
                const nextState: SlashSuggestionState = {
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

            // Get text before cursor within the current text block
            const textBefore = $from.parent.textBetween(0, $from.parentOffset, null, "\ufffc");

            // Match "/" at the start of line, or " /" preceded by a space.
            // Capture the query after "/"
            // Allow spaces after the first token so `/analyze path/to/file` stays active.
            // 1 語目以降にスペースを許可し、`/analyze path` 入力中もメニューを維持する。
            const match = textBefore.match(/(^|\s)\/([^\n]*)$/);

            if (match) {
              const query = match[2]; // text after "/"
              const from = $from.pos - match[0].length + match[1].length; // start at "/"
              const to = $from.pos;

              const decorations = DecorationSet.create(newState.doc, [
                Decoration.inline(from, to, {
                  class: "slash-command-typing",
                }),
              ]);

              const nextState: SlashSuggestionState = {
                active: true,
                query,
                range: { from, to },
                decorations,
              };

              onStateChange?.(nextState);
              return nextState;
            }

            // No match, deactivate
            if (prev.active) {
              const nextState: SlashSuggestionState = {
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
        },
      }),
    ];
  },
});
