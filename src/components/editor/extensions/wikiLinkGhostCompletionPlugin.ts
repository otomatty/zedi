import { Extension } from "@tiptap/core";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import type { MarkType, ResolvedPos } from "@tiptap/pm/model";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import type { EditorView } from "@tiptap/pm/view";
import { wikiLinkSuggestionPluginKey } from "./wikiLinkSuggestionPlugin";
import { tagSuggestionPluginKey } from "./tagSuggestionPlugin";
import { slashSuggestionPluginKey } from "./slashSuggestionPlugin";

export interface WikiLinkGhostCompletionCandidate {
  id: string;
  title: string;
  isDeleted?: boolean;
}

export interface WikiLinkGhostCompletionState {
  active: boolean;
  range: { from: number; to: number } | null;
  query: string;
  candidate: WikiLinkGhostCompletionCandidate | null;
  suffix: string;
  decorations: DecorationSet;
}

export const wikiLinkGhostCompletionPluginKey = new PluginKey<WikiLinkGhostCompletionState>(
  "wikiLinkGhostCompletion",
);

export interface WikiLinkGhostCompletionOptions {
  /** トランザクションごとに呼ばれる。ホストは ref を保持して `ref.current` を返し、候補更新でエディタを作り直さずに済ませる。 */
  getCandidates: () => ReadonlyArray<WikiLinkGhostCompletionCandidate>;

  onStateChange?: (state: WikiLinkGhostCompletionState) => void;

  allowedNodeTypes?: ReadonlySet<string>;
}

/** コード系は `parent.type.spec.code` で別途除外するため含めない。`taskItem` は `listItem` と別名なので両方列挙する。 */
const DEFAULT_ALLOWED_NODE_TYPES: ReadonlySet<string> = new Set([
  "paragraph",
  "heading",
  "listItem",
  "list_item",
  "taskItem",
  "task_item",
  "blockquote",
  "tableCell",
  "table_cell",
  "tableHeader",
  "table_header",
]);

/** 直接の親が許容リストを満たしていても、祖先がこれらなら不発火（タイトル・キャプション等の本文外）。 */
const EXCLUDED_ANCESTOR_NODE_TYPES: ReadonlySet<string> = new Set([
  "title",
  "caption",
  "codeBlock",
  "code_block",
]);

const GHOST_CLASS = "wiki-link-ghost-completion";

const GHOST_DATA_ATTR = "data-ghost-completion";

function createInactiveState(): WikiLinkGhostCompletionState {
  return {
    active: false,
    range: null,
    query: "",
    candidate: null,
    suffix: "",
    decorations: DecorationSet.empty,
  };
}

function deactivate(
  prev: WikiLinkGhostCompletionState,
  onStateChange: ((s: WikiLinkGhostCompletionState) => void) | undefined,
): WikiLinkGhostCompletionState {
  if (!prev.active) return prev;
  const next = createInactiveState();
  onStateChange?.(next);
  return next;
}

function findContextSuppression(
  newState: EditorState,
  allowedNodeTypes: ReadonlySet<string>,
): string | null {
  const { selection, schema } = newState;
  if (!selection.empty) return "range-selection";

  if (wikiLinkSuggestionPluginKey.getState(newState)?.active) return "wiki-suggestion-active";
  if (tagSuggestionPluginKey.getState(newState)?.active) return "tag-suggestion-active";
  // Slash サジェストが開いている間は同時に発火させない。`SlashSuggestionPlugin`
  // は空白を含むクエリでも active を保つため (`/(^|\\s)\\/([^\\n]*)$/`)、
  // 「`/cmd Ghost`」のような入力でゴーストと UI が二重に出るのを抑止する。
  // また Tab を奪われずスラッシュメニュー側のキー操作を維持する。
  // Mutually exclude with the slash menu: `SlashSuggestionPlugin` stays
  // active across spaces, so `/cmd Ghost` would otherwise double-fire the
  // ghost widget and steal Tab from the slash command flow.
  if (slashSuggestionPluginKey.getState(newState)?.active) return "slash-suggestion-active";

  const { $from } = selection;
  if ($from.parent.type.spec.code) return "code-block";
  if (isInsideInlineCode($from, schema.marks)) return "inline-code";
  if (isInsideExcludedAncestor($from)) return "excluded-ancestor";
  if (!allowedNodeTypes.has($from.parent.type.name)) return "disallowed-parent";

  const wikiLinkMark = schema.marks.wikiLink;
  if (wikiLinkMark && wikiLinkMark.isInSet($from.marks())) return "inside-wiki-link";

  return null;
}

/** 2 文字未満、非テキストノード混在、他フローの先導文字（`[` `]` `#` `@` `/`）始まりのときは `null`。 */
function extractTypedWord($from: ResolvedPos): string | null {
  const textBefore = $from.parent.textBetween(0, $from.parentOffset, null, "￼");
  const match = textBefore.match(/(\S+)$/);
  if (!match) return null;
  const word = match[1];
  if (word.includes("￼")) return null;
  if (word.length < 2) return null;
  const first = word[0];
  if (first === "[" || first === "]" || first === "#" || first === "@" || first === "/") {
    return null;
  }
  return word;
}

/** 削除済みと完全一致は除外し、同 prefix の複数候補は最短タイトルを優先する。 */
function findBestCandidate(
  typedWord: string,
  pages: ReadonlyArray<WikiLinkGhostCompletionCandidate>,
): WikiLinkGhostCompletionCandidate | null {
  const lowered = typedWord.toLowerCase();
  let best: WikiLinkGhostCompletionCandidate | null = null;
  for (const p of pages) {
    if (p.isDeleted) continue;
    if (p.title.length <= typedWord.length) continue;
    if (!p.title.toLowerCase().startsWith(lowered)) continue;
    if (!best || p.title.length < best.title.length) {
      best = p;
    }
  }
  return best;
}

function isInsideInlineCode($from: ResolvedPos, schemaMarks: Record<string, MarkType>): boolean {
  const codeMark = schemaMarks.code;
  if (!codeMark) return false;
  return Boolean(codeMark.isInSet($from.marks()));
}

function isInsideExcludedAncestor($from: ResolvedPos): boolean {
  for (let depth = $from.depth; depth >= 0; depth--) {
    const name = $from.node(depth).type.name;
    if (EXCLUDED_ANCESTOR_NODE_TYPES.has(name)) return true;
  }
  return false;
}

export function buildGhostCompletionWidget(
  suffix: string,
  candidate: WikiLinkGhostCompletionCandidate,
): HTMLElement {
  const span = document.createElement("span");
  span.className = GHOST_CLASS;
  span.textContent = suffix;
  span.setAttribute(GHOST_DATA_ATTR, "true");
  span.setAttribute("data-target-id", candidate.id);
  // Prevent the caret from entering the widget — critical for IME and
  // mobile, where the browser may otherwise place the selection inside.
  // キャレットが widget 内部に入るのを防ぐ。IME / モバイルで重要。
  span.setAttribute("contenteditable", "false");
  return span;
}

/** 同じトランザクションで `close` メタを送り、プラグインを非アクティブに倒す。 */
export function buildConfirmTransaction(
  state: EditorState,
  range: { from: number; to: number },
  candidate: WikiLinkGhostCompletionCandidate,
): Transaction | null {
  const wikiLinkMarkType = state.schema.marks.wikiLink;
  if (!wikiLinkMarkType) return null;
  const mark = wikiLinkMarkType.create({
    title: candidate.title,
    exists: true,
    referenced: false,
    targetId: candidate.id,
  });
  const tr = state.tr.replaceWith(range.from, range.to, state.schema.text(candidate.title, [mark]));
  // Place the cursor right after the inserted title so the user can keep
  // typing. `replaceWith` maps selection forward but we set it explicitly
  // for clarity (and to defeat any sticky-mark inheritance).
  // 挿入直後に caret を置く。マークの sticky inheritance を防ぐためにも明示。
  const cursorAt = range.from + candidate.title.length;
  tr.setSelection(TextSelection.create(tr.doc, cursorAt));
  // Strip stored marks so the user's next keystroke is not styled as a wikiLink.
  // 次の打鍵が wikiLink マークを引き継がないように storedMarks をクリア。
  tr.setStoredMarks([]);
  tr.setMeta(wikiLinkGhostCompletionPluginKey, { close: true });
  return tr;
}

function confirmGhostCompletion(view: EditorView, state: WikiLinkGhostCompletionState): boolean {
  if (!state.active || !state.range || !state.candidate) return false;
  const tr = buildConfirmTransaction(view.state, state.range, state.candidate);
  if (!tr) return false;
  view.dispatch(tr);
  return true;
}

/** IME 変換中（compositionstart で即 close）、範囲選択中、他の suggestion プラグインが active、既存 `wikiLink` マーク内、コード・`title`・`caption` 内では出さない。確定は Tab（デスクトップ）かチップのタップ（モバイル）。 */
export const WikiLinkGhostCompletionPlugin = Extension.create<WikiLinkGhostCompletionOptions>({
  name: "wikiLinkGhostCompletion",

  addOptions() {
    return {
      getCandidates: () => [],
      onStateChange: undefined,
      allowedNodeTypes: undefined,
    };
  },

  addProseMirrorPlugins() {
    const { onStateChange, getCandidates } = this.options;
    const allowedNodeTypes = this.options.allowedNodeTypes ?? DEFAULT_ALLOWED_NODE_TYPES;

    return [
      new Plugin<WikiLinkGhostCompletionState>({
        key: wikiLinkGhostCompletionPluginKey,

        state: {
          init() {
            return createInactiveState();
          },

          apply(tr, prev, _oldState, newState) {
            // Explicit close meta (Escape, confirm, compositionstart) wins
            // over everything else.
            // 明示的な close メタ（Esc / 確定 / IME 開始）は最優先で適用。
            if (tr.getMeta(wikiLinkGhostCompletionPluginKey)?.close) {
              return deactivate(prev, onStateChange);
            }

            // Context-level disqualifiers (selection / sibling plugins / node
            // type / existing mark). Bundled in `findContextSuppression` so
            // this branch list does not balloon the apply cyclomatic complexity.
            // 文脈レベルの抑止理由（選択 / 他プラグイン active / ノード種別 /
            // 既存マーク）はまとめてヘルパーで判定する。
            if (findContextSuppression(newState, allowedNodeTypes)) {
              return deactivate(prev, onStateChange);
            }

            const { $from } = newState.selection;
            const typedWord = extractTypedWord($from);
            if (!typedWord) {
              return deactivate(prev, onStateChange);
            }

            const candidate = findBestCandidate(typedWord, getCandidates());
            if (!candidate) {
              return deactivate(prev, onStateChange);
            }

            const suffix = candidate.title.slice(typedWord.length);
            if (suffix.length === 0) {
              return deactivate(prev, onStateChange);
            }

            const range = { from: $from.pos - typedWord.length, to: $from.pos };
            const widget = Decoration.widget(
              range.to,
              () => buildGhostCompletionWidget(suffix, candidate),
              {
                side: 1,
                ignoreSelection: true,
                // Stable key so ProseMirror reuses the DOM node when the
                // suffix is unchanged across rapid transactions → no flicker.
                // suffix 不変なら ProseMirror が DOM を再利用してフリッカ抑止。
                key: `ghost:${candidate.id}:${suffix}`,
              },
            );
            const decorations = DecorationSet.create(newState.doc, [widget]);

            const next: WikiLinkGhostCompletionState = {
              active: true,
              range,
              query: typedWord,
              candidate: {
                id: candidate.id,
                title: candidate.title,
                isDeleted: candidate.isDeleted,
              },
              suffix,
              decorations,
            };
            onStateChange?.(next);
            return next;
          },
        },

        props: {
          decorations(state) {
            return this.getState(state)?.decorations ?? DecorationSet.empty;
          },

          handleKeyDown(view: EditorView, event: KeyboardEvent) {
            const pluginState = wikiLinkGhostCompletionPluginKey.getState(view.state);
            if (!pluginState?.active) return false;

            // Never interfere with IME composition.
            // IME 変換中は一切干渉しない。
            if (view.composing) return false;

            if (event.key === "Escape") {
              view.dispatch(
                view.state.tr.setMeta(wikiLinkGhostCompletionPluginKey, { close: true }),
              );
              return true;
            }

            if (
              event.key === "Tab" &&
              !event.shiftKey &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.altKey
            ) {
              event.preventDefault();
              return confirmGhostCompletion(view, pluginState);
            }

            return false;
          },

          handleDOMEvents: {
            // Mobile chip tap / desktop mouse confirmation. Use mousedown
            // (not click) so we beat ProseMirror's own selection handling.
            // モバイルのチップタップ・デスクトップのマウス確定。`mousedown`
            // で ProseMirror の selection 処理より先に確定する。
            mousedown(view, event) {
              // `event.target` はテキストノードなど `Element` ではないことも
              // ある。`closest` を安全に呼ぶため `instanceof Element` で絞る。
              // Guard against non-Element targets (e.g. text nodes) so we can
              // safely call `closest` without runtime errors.
              const target = event.target;
              if (!(target instanceof Element)) return false;
              if (!target.closest(`[${GHOST_DATA_ATTR}="true"]`)) return false;
              const pluginState = wikiLinkGhostCompletionPluginKey.getState(view.state);
              if (!pluginState?.active) return false;
              event.preventDefault();
              return confirmGhostCompletion(view, pluginState);
            },

            touchstart(view, event) {
              // mousedown と同じ理由で `instanceof Element` ガード。
              // Same Element guard as mousedown above.
              const target = event.target;
              if (!(target instanceof Element)) return false;
              if (!target.closest(`[${GHOST_DATA_ATTR}="true"]`)) return false;
              const pluginState = wikiLinkGhostCompletionPluginKey.getState(view.state);
              if (!pluginState?.active) return false;
              event.preventDefault();
              return confirmGhostCompletion(view, pluginState);
            },

            // Dismiss the moment IME composition starts. The next apply after
            // `compositionend` re-evaluates against the committed text.
            // IME 変換開始時にゴーストを消す。`compositionend` 後は通常通り。
            compositionstart(view) {
              const pluginState = wikiLinkGhostCompletionPluginKey.getState(view.state);
              if (!pluginState?.active) return false;
              view.dispatch(
                view.state.tr.setMeta(wikiLinkGhostCompletionPluginKey, { close: true }),
              );
              return false;
            },
          },
        },
      }),
    ];
  },
});
