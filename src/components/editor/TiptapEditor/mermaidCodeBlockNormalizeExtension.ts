import { Extension } from "@tiptap/core";
import type { EditorState, Transaction } from "@tiptap/pm/state";
import { Plugin, PluginKey } from "@tiptap/pm/state";

const mermaidCodeBlockNormalizeKey = new PluginKey("mermaidCodeBlockNormalize");

function isCodeBlockType(typeName: string): boolean {
  return typeName === "codeBlock" || typeName === "code_block";
}

function isMermaidLanguage(attrs: Record<string, unknown> | null | undefined): boolean {
  const value = attrs?.language;
  if (typeof value !== "string") return false;
  return value.trim().toLowerCase() === "mermaid";
}

/** 降順で置換する。先の置換でオフセットがずれて後続の位置が無効にならないようにするため（Issue #945）。 */
function buildMermaidNormalizeTr(state: EditorState): Transaction | null {
  const mermaidType = state.schema.nodes.mermaid;
  // mermaid ノードがスキーマに存在しない（プレビュー用拡張セット等）場合は何もしない。
  // Bail out gracefully when the `mermaid` node is not part of the schema
  // (e.g. lightweight preview extension sets).
  if (!mermaidType) return null;

  type Target = { pos: number; nodeSize: number; code: string };
  const targets: Target[] = [];

  state.doc.descendants((node, pos) => {
    if (!isCodeBlockType(node.type.name)) {
      // 内部に codeBlock がさらに入れ子になることは無いが、ネストブロック（list 等）の
      // 走査を続けるため true を返す。
      // Continue descending into other block types (lists, tables, etc.).
      return true;
    }
    if (!isMermaidLanguage(node.attrs)) {
      // 非 mermaid の codeBlock 配下にはこれ以上探す対象がない。
      // No mermaid targets nest inside non-mermaid code blocks.
      return false;
    }
    targets.push({ pos, nodeSize: node.nodeSize, code: node.textContent });
    return false;
  });

  if (targets.length === 0) return null;

  let tr: Transaction | null = null;
  // 末尾から置換することでオフセットの巻き戻りを避ける。
  // Replace from the end backwards to keep positions stable across edits.
  for (let i = targets.length - 1; i >= 0; i -= 1) {
    const { pos, nodeSize, code } = targets[i];
    // 末尾の改行は描画時のノイズになるため除去する（pasted/imported source も同様）。
    // Strip trailing newlines so the rendered diagram does not have stray
    // whitespace, matching the paste-side `transformMermaidCodeBlocksInContent`.
    const trimmedCode = code.replace(/\n+$/u, "");
    const mermaidNode = mermaidType.create({ code: trimmedCode });
    if (!tr) {
      tr = state.tr;
      // 自動的なフォーマット移行（lazy migration）はユーザー操作ではないため、
      // undo 履歴に積まない。これを忘れると Cmd+Z で `mermaid` → `codeBlock` に
      // 戻ってしまい、再度プラグインが変換してループする恐れがある。
      // The lazy migration is a passive normalisation, not a user edit, so it
      // must stay out of the undo stack—otherwise Cmd+Z would revert the
      // `mermaid` node back to a `codeBlock`, only for the plugin to convert
      // it again on the next transaction (potential undo/redo bounce).
      tr.setMeta("addToHistory", false);
    }
    tr.replaceWith(pos, pos + nodeSize, mermaidNode);
  }
  return tr;
}

/**
 * 初期 doc は appendTransaction を通らないため view マウント時にも実行する。
 * 変換は通常の編集として他クライアントへ同期される（意図した lazy migration）。
 */
export const MermaidCodeBlockNormalize = Extension.create({
  name: "mermaidCodeBlockNormalize",
  addProseMirrorPlugins() {
    return [
      new Plugin({
        key: mermaidCodeBlockNormalizeKey,
        view(view) {
          queueMicrotask(() => {
            if (view.isDestroyed) return;
            const tr = buildMermaidNormalizeTr(view.state);
            if (tr) {
              view.dispatch(tr);
            }
          });
          return {};
        },
        appendTransaction(transactions, _oldState, newState) {
          // `docChanged` の無いトランザクション（選択変更など）は対象外。
          // Skip transactions that don't touch the doc (selection-only changes).
          if (!transactions.some((tr) => tr.docChanged)) {
            return null;
          }
          return buildMermaidNormalizeTr(newState);
        },
      }),
    ];
  },
});
