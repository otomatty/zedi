import StarterKit from "@tiptap/starter-kit";
import { Markdown } from "@tiptap/markdown";
import Placeholder from "@tiptap/extension-placeholder";
import Link from "@tiptap/extension-link";
import Typography from "@tiptap/extension-typography";
import Collaboration from "@tiptap/extension-collaboration";
import CollaborationCaret from "@tiptap/extension-collaboration-caret";
import { TaskList } from "@tiptap/extension-task-list";
import { TaskItem } from "@tiptap/extension-task-item";
import { Highlight } from "@tiptap/extension-highlight";
import { Underline } from "@tiptap/extension-underline";
import { Table, TableRow, TableCell, TableHeader } from "@tiptap/extension-table";
import { TextStyle } from "@tiptap/extension-text-style";
import { Color } from "@tiptap/extension-color";
import { Mathematics } from "@tiptap/extension-mathematics";
import { common, createLowlight } from "lowlight";
import { CodeBlockWithCopy } from "../extensions/CodeBlockWithCopyExtension";
import { ImageUpload, type ImageUploadOptions } from "../extensions/ImageUploadExtension";
import { StorageImage, type StorageImageOptions } from "../extensions/StorageImageExtension";
import { VideoExtension } from "../extensions/VideoExtension";
import { MediaPlaceholderExtension } from "../extensions/MediaPlaceholderExtension";
import { WikiLink } from "../extensions/WikiLinkExtension";
import { Tag } from "../extensions/TagExtension";
import { Mermaid } from "../extensions/MermaidExtension";
import { YouTubeEmbed } from "../extensions/YouTubeEmbedExtension";
import { HtmlArtifact } from "../extensions/HtmlArtifactExtension";
import { MarkdownPaste } from "../extensions/MarkdownPasteExtension";
import {
  WikiLinkSuggestionPlugin,
  type WikiLinkSuggestionState,
} from "../extensions/wikiLinkSuggestionPlugin";
import {
  SlashSuggestionPlugin,
  type SlashSuggestionState,
} from "../extensions/slashSuggestionPlugin";
import { TagSuggestionPlugin, type TagSuggestionState } from "../extensions/tagSuggestionPlugin";
import {
  WikiLinkGhostCompletionPlugin,
  type WikiLinkGhostCompletionCandidate,
  type WikiLinkGhostCompletionState,
} from "../extensions/wikiLinkGhostCompletionPlugin";
import { HeadingLevelClamp } from "./headingLevelClampExtension";
import { MermaidCodeBlockNormalize } from "./mermaidCodeBlockNormalizeExtension";
import type { Extension } from "@tiptap/core";
import type * as Y from "yjs";
import type { Awareness } from "y-protocols/awareness";

export const lowlight = createLowlight(common);

export const CODE_BLOCK_LANGUAGES: { value: string; label: string }[] = [
  { value: "", label: "Plain text" },
  { value: "bash", label: "Bash" },
  { value: "c", label: "C" },
  { value: "cpp", label: "C++" },
  { value: "csharp", label: "C#" },
  { value: "css", label: "CSS" },
  { value: "diff", label: "Diff" },
  { value: "go", label: "Go" },
  { value: "graphql", label: "GraphQL" },
  { value: "ini", label: "INI" },
  { value: "java", label: "Java" },
  { value: "javascript", label: "JavaScript" },
  { value: "json", label: "JSON" },
  { value: "kotlin", label: "Kotlin" },
  { value: "less", label: "Less" },
  { value: "lua", label: "Lua" },
  { value: "makefile", label: "Makefile" },
  { value: "markdown", label: "Markdown" },
  { value: "objectivec", label: "Objective-C" },
  { value: "perl", label: "Perl" },
  { value: "php", label: "PHP" },
  { value: "python", label: "Python" },
  { value: "r", label: "R" },
  { value: "ruby", label: "Ruby" },
  { value: "rust", label: "Rust" },
  { value: "scss", label: "SCSS" },
  { value: "shell", label: "Shell" },
  { value: "sql", label: "SQL" },
  { value: "swift", label: "Swift" },
  { value: "typescript", label: "TypeScript" },
  { value: "vbnet", label: "VB.NET" },
  { value: "wasm", label: "WebAssembly" },
  { value: "xml", label: "XML / HTML" },
  { value: "yaml", label: "YAML" },
];

export interface CollaborationExtensionsOptions {
  document: Y.Doc;
  field: string;
  /** 未指定（ローカルモード）のとき CollaborationCaret は追加しない。 */
  awareness?: Awareness;
  user: { name: string; color: string };
}

export interface EditorExtensionsOptions {
  placeholder: string;
  onLinkClick: (title: string, options?: { newTab?: boolean }) => void;
  /** `#` を除いたタグ名を受け取る（issue #725）。 */
  onTagClick?: (name: string) => void;
  onStateChange: (state: WikiLinkSuggestionState) => void;
  onSlashStateChange: (state: SlashSuggestionState) => void;
  onTagSuggestionStateChange: (state: TagSuggestionState) => void;
  /** ref を包んだ getter を渡す。候補が更新されてもエディタを再生成させないため。 */
  getGhostCompletionCandidates?: () => ReadonlyArray<WikiLinkGhostCompletionCandidate>;
  onGhostCompletionStateChange?: (state: WikiLinkGhostCompletionState) => void;
  imageUploadOptions: Partial<ImageUploadOptions>;
  imageOptions: Partial<StorageImageOptions>;
  /** 指定すると Y.js 協調編集とキャレットが有効になり、StarterKit の history は無効化される。 */
  collaboration?: CollaborationExtensionsOptions;
}

interface CommonEditorExtensionsOptions {
  placeholder?: string;
  onLinkClick: (title: string, options?: { newTab?: boolean }) => void;
  onTagClick?: (name: string) => void;
  onStateChange?: (state: WikiLinkSuggestionState) => void;
  onSlashStateChange?: (state: SlashSuggestionState) => void;
  onTagSuggestionStateChange?: (state: TagSuggestionState) => void;
  getGhostCompletionCandidates?: () => ReadonlyArray<WikiLinkGhostCompletionCandidate>;
  onGhostCompletionStateChange?: (state: WikiLinkGhostCompletionState) => void;
  imageUploadOptions?: Partial<ImageUploadOptions>;
  imageOptions?: Partial<StorageImageOptions>;
  includePlaceholder?: boolean;
  includeInteractionPlugins?: boolean;
  collaboration?: CollaborationExtensionsOptions;
}

function createCommonEditorExtensions(options: CommonEditorExtensionsOptions): Extension[] {
  const useCollaboration = Boolean(options.collaboration);

  return [
    StarterKit.configure({
      heading: {
        // Body headings span h2–h5 (Markdown `#`/`##`/`###`/`####` map to 2/3/4/5).
        // The page title is the only h1 and lives outside the editor document.
        levels: [2, 3, 4, 5],
      },
      // Y.js が履歴を管理するためコラボ時は無効
      undoRedo: useCollaboration ? false : undefined,
      // 下で独自設定の Link を使うため StarterKit の link は無効
      link: false,
      // CodeBlockLowlight を使うため StarterKit の codeBlock は無効
      codeBlock: false,
      // 下で個別に Underline を追加するため StarterKit の underline は無効
      underline: false,
    }),
    // Legacy h1 + collab: normalize to h2 after each change / 旧 h1 や Y.Doc 取り込みを h2 に揃える
    HeadingLevelClamp,
    Markdown.configure({
      markedOptions: { gfm: true },
    }),
    MarkdownPaste,
    // Typography for smart quotes and dashes
    Typography,
    ...(options.includePlaceholder
      ? [
          Placeholder.configure({
            placeholder: options.placeholder ?? "",
            emptyEditorClass: "is-editor-empty",
          }),
        ]
      : []),
    Link.configure({
      openOnClick: true,
      HTMLAttributes: {
        class: "external-link text-blue-600 hover:underline cursor-pointer",
        target: "_blank",
        rel: "noopener noreferrer",
      },
      // XSS対策: javascript: 等の危険なプロトコルを拒否
      isAllowedUri: (url) => {
        const value = (url ?? "").trim();
        if (!value) return false;
        // 相対URL・アンカー（プロトコルなし）を許可
        if (!/^[a-z][a-z0-9+.-]*:/i.test(value)) return true;
        // http(s) は :// を必須にし、http:example.com 形式を拒否
        if (/^https?:\/\//i.test(value)) return true;
        if (/^(mailto|tel):/i.test(value)) return true;
        return false;
      },
    }),
    // --- Phase 1: TaskList, Highlight, Underline ---
    TaskList,
    TaskItem.configure({
      nested: true,
    }),
    Highlight.configure({
      multicolor: false,
    }),
    Underline,
    // --- Phase 1: Code Block with syntax highlighting and copy button ---
    CodeBlockWithCopy.configure({
      lowlight,
      defaultLanguage: null,
    }),
    // --- Phase 2: Table ---
    Table.configure({
      resizable: false,
    }),
    TableRow,
    TableCell,
    TableHeader,
    // --- Phase 3: Text Color ---
    TextStyle,
    Color,
    // --- Phase 4: Mathematics ---
    Mathematics.configure({
      katexOptions: {
        throwOnError: false,
      },
    }),
    // --- WikiLink ---
    WikiLink.configure({
      onLinkClick: options.onLinkClick,
    }),
    // --- Tag (`#name`) ---
    // タグはクリック時にページ遷移し、ゴースト/参照状態の表示も WikiLink と揃える。
    // Tags share the WikiLink data model; clicking navigates to the target page.
    // See issue #725 (Phase 1).
    Tag.configure({
      onTagClick: options.onTagClick ?? options.onLinkClick,
    }),
    ...(options.includeInteractionPlugins
      ? [
          WikiLinkSuggestionPlugin.configure({
            onStateChange: options.onStateChange ?? (() => undefined),
          }),
          // --- Phase 0: Slash Command ---
          SlashSuggestionPlugin.configure({
            onStateChange: options.onSlashStateChange ?? (() => undefined),
          }),
          // --- Phase 2: Tag (`#name`) suggestion (issue #767) ---
          // 入力規則 (#766) との二重マーク化を避けるため、`TagExtension` の
          // `addInputRules` ハンドラがこのプラグインの active 状態を見て発火を
          // 抑止する。Esc で閉じた後の終端文字は通常どおり入力規則経路で
          // マーク化される（フォールバック契約）。
          // Coordinated with `TagExtension.addInputRules`: while this plugin is
          // active the input rule short-circuits to avoid double-marking; after
          // Esc the rule fires normally (Esc-then-terminator fallback).
          TagSuggestionPlugin.configure({
            onStateChange: options.onTagSuggestionStateChange ?? (() => undefined),
          }),
          // --- Inline ghost completion (issue #930) ---
          // 登録順は WikiLinkSuggestion → TagSuggestion → Ghost にすることで、
          // 同一トランザクション内で `[[` / `#` のサジェスト状態が先に更新され、
          // Ghost 側の `apply` がそれらの最新 `active` を参照して自己抑止できる。
          // Order matters: registered after WikiLinkSuggestion and
          // TagSuggestion so the ghost's `apply` can read their updated
          // `active` flags within the same transaction and suppress itself.
          WikiLinkGhostCompletionPlugin.configure({
            getCandidates: options.getGhostCompletionCandidates ?? (() => []),
            onStateChange: options.onGhostCompletionStateChange ?? (() => undefined),
          }),
        ]
      : []),
    // --- Image ---
    ImageUpload.configure({
      HTMLAttributes: {},
      ...options.imageUploadOptions,
    }),
    StorageImage.configure({
      inline: false,
      allowBase64: false,
      HTMLAttributes: {
        class: "tiptap-image max-w-full h-auto rounded-lg my-4",
      },
      ...options.imageOptions,
    }),
    // --- Video (HTML5 native playback) ---
    // --- ビデオ（HTML5 ネイティブ再生） ---
    VideoExtension.configure({
      HTMLAttributes: {
        class: "tiptap-video w-full max-w-full h-auto rounded-lg my-4",
      },
    }),
    // --- Unified media insertion placeholder (/image, /video slash commands) ---
    // --- 統合メディア挿入プレースホルダー（/image、/video スラッシュコマンド） ---
    MediaPlaceholderExtension,
    Mermaid,
    // ``` ```mermaid ``` ``` 由来の codeBlock を mermaid ノードに正規化する。
    // Mermaid 拡張より後に登録することで、変換先の `mermaid` ノードがスキーマに
    // 存在することを保証する（Issue #945）。
    // Lazy-migrate legacy `codeBlock(language=mermaid)` to `mermaid` nodes.
    // Registered after `Mermaid` so the target node is guaranteed to be in the
    // schema (Issue #945).
    MermaidCodeBlockNormalize,
    // --- YouTube Embed ---
    YouTubeEmbed,
    // --- HTML Artifact (Claude interactive HTML) ---
    HtmlArtifact,
    // Y.js リアルタイムコラボレーション（オプション）
    ...(options.collaboration
      ? [
          Collaboration.configure({
            document: options.collaboration.document,
            field: options.collaboration.field,
          }),
          // CollaborationCaret は awareness がある場合（collaborative モード）のみ追加
          ...(options.collaboration.awareness
            ? [
                CollaborationCaret.configure({
                  provider: { awareness: options.collaboration.awareness },
                  user: options.collaboration.user,
                }),
              ]
            : []),
        ]
      : []),
  ] as Extension[];
}

export function createEditorExtensions(options: EditorExtensionsOptions): Extension[] {
  return createCommonEditorExtensions({
    placeholder: options.placeholder,
    onLinkClick: options.onLinkClick,
    onTagClick: options.onTagClick,
    onStateChange: options.onStateChange,
    onSlashStateChange: options.onSlashStateChange,
    onTagSuggestionStateChange: options.onTagSuggestionStateChange,
    getGhostCompletionCandidates: options.getGhostCompletionCandidates,
    onGhostCompletionStateChange: options.onGhostCompletionStateChange,
    imageUploadOptions: options.imageUploadOptions,
    imageOptions: options.imageOptions,
    includePlaceholder: true,
    includeInteractionPlugins: true,
    collaboration: options.collaboration,
  });
}

export function createSnapshotPreviewExtensions(): Extension[] {
  return createCommonEditorExtensions({
    onLinkClick: () => undefined,
    imageUploadOptions: {},
    imageOptions: {},
    includePlaceholder: false,
    includeInteractionPlugins: false,
  });
}

/** コードブロックのスペルチェックは `CodeBlockWithCopyNodeView` 側で制御する。 */
export const defaultEditorProps = {
  attributes: {
    class: "tiptap-editor focus:outline-none",
  },
};
