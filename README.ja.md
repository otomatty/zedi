> **言語:** [English](README.md) | 日本語

<p align="center">
  <img src="src/client/public/icon.svg" alt="Zedi Logo" width="120" height="120" />
</p>

<h1 align="center">Zedi</h1>

<p align="center">
  <strong>Zero-Friction Knowledge Network</strong><br />
  思考を宇宙のように拡張する、AIネイティブなナレッジアプリ
</p>

<p align="center">
  <a href="#features">Features</a> •
  <a href="#demo">Demo</a> •
  <a href="#getting-started">Getting Started</a> •
  <a href="#tech-stack">Tech Stack</a> •
  <a href="#roadmap">Roadmap</a> •
  <a href="#contributing">Contributing</a>
</p>

<p align="center">
  <img src="https://img.shields.io/badge/status-alpha-orange" alt="Status: Alpha" />
  <img src="https://img.shields.io/badge/license-BSL%201.1-blue" alt="License: BSL 1.1" />
  <img src="https://img.shields.io/badge/PRs-welcome-brightgreen" alt="PRs Welcome" />
</p>

---

## 🌟 Overview

**Zedi** は、「書くストレス」と「整理する義務」からあなたを解放するナレッジアプリです。

従来のメモアプリでは、情報をフォルダに分類し、手動でリンクを作成する必要がありました。Zedi は AI による足場生成（Scaffolding）と WikiLink によるネットワーク構造で、思考を自然に拡張させます。

### 💡 デザイン原則

- **Speed & Flow** — 起動0秒、保存不要。思考の速度で書ける
- **Context over Folder** — フォルダ不要。時間とリンクで自然に整理
- **Atomic & Constraint** — 1ページ1アイデア。小さく繋げる
- **Scaffolding by AI** — AIが知識の足場を自動生成
- **Dormant Seeds** — 未整理のメモも「発芽待ちの種」として許容

---

## ✨ Features

> **Note:** Zedi は Cloudflare Worker 1 本の構成に作り直しています。以下の機能にはまだ作り直していないものがあります。実装済みと未実装は [docs/architecture.ja.md](docs/architecture.ja.md) を参照してください。

### 📅 Date Grid

日付ごとにグループ化されたページをグリッド表示。「いつ何を書いたか」が一目瞭然。

### 🔗 WikiLinks

`[[ページタイトル]]` 記法で簡単にページ間リンク。オートコンプリート付きで既存ページにすばやくアクセス。

### 🤖 AI Wiki Generator

キーワードを選択して AI に解説を生成させると、関連トピックへのリンクも自動挿入。知識のネットワークが自動的に広がります。

### 🌐 Web Clipper

URL を入力するだけで Web ページの本文を自動抽出。あとから自分のペースでキーワードをリンク化できます。

### 🔍 Global Search

`Cmd+K` / `Ctrl+K` で全文検索を起動。キーワードを含むページを瞬時に発見。

### 🔀 Linked Pages

ページ下部に関連ページを自動表示：

- **Outgoing Links** — このページからリンクしている先
- **Backlinks** — このページにリンクしている元
- **2-hop Links** — リンク先のリンク先まで辿れる

### ⌨️ Keyboard Shortcuts

- `Cmd/Ctrl + K` — グローバル検索
- `Cmd/Ctrl + N` — 新規ページ作成
- `Cmd/Ctrl + H` — ホーム画面へ
- `Cmd/Ctrl + /` — ショートカット一覧

### 📝 Markdown Editor

Tiptap ベースのリッチエディタ。Markdown ショートカットでシームレスに書ける。

- `# ` → 見出し
- `- ` → 箇条書き
- `> ` → 引用
- `**text**` → 太字
- `` ` `` → コードブロック

---

## 🎬 Demo

> 🚧 **Coming Soon** — スクリーンショットとデモ動画を準備中です

<!--
Demo screenshots: place assets under src/client/public/ when available. Specs are expressed by code (names and types) and tests; see AGENTS.md.
-->

---

## 🚀 Getting Started

### 前提条件

- [Bun](https://bun.sh/) v1.0 以上（必須）
- [Node.js](https://nodejs.org/) v24 以上（任意。CI・一部スクリプトで使用。`.nvmrc` / `engines.node` 参照）

### クイックスタート

```bash
# リポジトリをクローン
git clone https://github.com/otomatty/zedi.git
cd zedi

# 初回セットアップ（依存関係 + Git hooks + .dev.vars + ビルド検証 + エージェントミラー）
bun run init

# アプリを起動（Worker とテスト用 IdP を wrangler dev で起動）
bun run db:migrate   # 初回のみ: ローカル D1 にマイグレーションを適用
bun run build        # Worker はビルド済みの SPA を配信する
bun run dev:worker
```

ブラウザで http://localhost:8787 を開いてください。アプリも道具も、`bun.lock` も、リポジトリ直下にあります。

### 環境変数

アプリのローカル設定は `.dev.vars` に置きます（`bun run init` が `.dev.vars.example` から作ります）。詳細は [docs/architecture.ja.md](docs/architecture.ja.md) を参照してください。

---

## 🛠 Tech Stack

| Category          | Technology                                                                                                                                                                                                                                                                                                                                                                                                    |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Frontend**      | `hono/jsx/dom` + TypeScript / 自作ルーター / Vite / Bun                                                                                                                                                                                                                                                                                                                                                       |
| **Editor**        | Tiptap 3 (ProseMirror) コア + Y.js による共同編集                                                                                                                                                                                                                                                                                                                                                             |
| **Data (client)** | TanStack Query core + TanStack Virtual core / IndexedDB (`y-indexeddb`) / PWA の Service Worker                                                                                                                                                                                                                                                                                                               |
| **Auth**          | [Better Auth](https://better-auth.com/)（Google サインイン + パスキー / TOTP の第二要素）                                                                                                                                                                                                                                                                                                                     |
| **Backend**       | Cloudflare Worker 1 本: Hono + Better Auth + D1 (Drizzle) + Durable Objects (Y.js)                                                                                                                                                                                                                                                                                                                            |
| **Account**       | セキュリティ画面から削除できる(メールアドレスの再入力と直前の 2 段階目)。残りは Cron が 5 分ごとに掃除                                                                                                                                                                                                                                                                                                        |
| **Sessions**      | セキュリティ画面で確認方法を消すか「ほかの端末からサインアウト」を押すと、今のセッション以外をすべて終えます。`/api/me`・`/api/second-factor/*`・`/api/account/*`・共同編集の接続は D1 を読むので、終えたセッションはすぐ断られ、開いている WebSocket は 30 秒ごとの確認で切れます（D1 を読めなかったときは次の確認で）。ほかの `/api/*`（ノートの読み書き）は、最大 5 分は Cookie キャッシュを信じたままです |
| **Database**      | D1（マイグレーション: `migrations/`）/ IndexedDB (local・ブラウザ)                                                                                                                                                                                                                                                                                                                                            |
| **Deploy**        | GitHub Actions。`main` への push で `staging` に自動、`production` は手動                                                                                                                                                                                                                                                                                                                                     |
| **CI/CD**         | GitHub Actions（lint / typecheck / test / smoke / mutation）                                                                                                                                                                                                                                                                                                                                                  |
| **Testing**       | Vitest（単体と workerd の統合）/ Playwright（ブラウザのスモークテスト）/ Stryker（Mutation）                                                                                                                                                                                                                                                                                                                  |
| **Tooling**       | Oxlint / Oxfmt / Husky + lint-staged / commitlint                                                                                                                                                                                                                                                                                                                                                             |

---

## 🗺 Roadmap

### ✅ 完了

- [x] Google サインイン + パスキー / 認証アプリの第二要素
- [x] ページ一覧と作成（D1・仮想スクロール）
- [x] WikiLink・`/` コマンド・`#タグ` つきの共同編集エディタ
- [x] Global Search（`Cmd+K`・全文検索）
- [x] ノートの共有（閲覧 / 編集・公開範囲）
- [x] PWA としてのオフライン利用

ロードマップの詳細は Issue / Discussions を参照してください。

---

## 🧪 Testing

```bash
bun run test        # 単体テスト + workerd の統合テスト
bun run typecheck
bun run smoke       # ブラウザのスモークテスト（先にビルド）

# Mutation テスト（変更した実装と、変更したテストの対応先）
bun run test:mutation:changed
```

品質指標・テスト方針（TDD / Mutation）・仕様の書き方は [AGENTS.md](AGENTS.md) を参照してください。

---

## 📁 Project Structure

Zedi は Cloudflare Worker 1 本（hono/jsx/dom、Hono、Better Auth、D1、Durable Objects）で動きます。以前の React アプリ（`src/`・`admin/`・`packages/`・`e2e/`）と旧バックエンドは削除済みで、コードはコミット `d523a97` で読めます。詳細は [docs/architecture.ja.md](docs/architecture.ja.md)。

```
src/client/              # hono/jsx/dom のクライアント（pages / ui / editor / lib / sw）
src/worker/              # Hono の API・Durable Objects・認証・D1 スキーマ
src/shared/              # client と worker の共有コード
src/testIdp/             # Google の代わりになるテスト用 IdP の Worker
migrations/              # D1 のマイグレーション（SQL）
docs/                    # アーキテクチャ・検証・運用の文書
scripts/                 # smoke / measure / mutation のスクリプト、init・文書の対チェック・エージェントのミラー
.agents/                 # エージェントのスキル・サブエージェント（正本）
.github/workflows/       # GitHub Actions（lint / typecheck / test / smoke / mutation / deploy）
```

---

## 🤝 Contributing

コントリビューションを歓迎します！

1. このリポジトリをフォーク
2. `main`ブランチから機能ブランチを作成 (`git checkout -b feature/amazing-feature`)
3. 変更をコミット (`git commit -m 'feat: add amazing feature'`)
4. ブランチをプッシュ (`git push origin feature/amazing-feature`)
5. `main`ブランチに対して Pull Request を作成

詳細は [CONTRIBUTING.ja.md](CONTRIBUTING.ja.md) と [AGENTS.md](AGENTS.md)（ブランチ・PR・マージ方法）を参照してください。

---

## 📄 License

このプロジェクトは **Business Source License 1.1 (BSL 1.1)** の下で公開されています（Source-Available）。商用の競合サービスとしての提供は制限されますが、個人利用・社内利用・改変・再配布は許可されています。初回公開から **4 年後** に [Mozilla Public License 2.0 (MPL 2.0)](https://www.mozilla.org/en-US/MPL/2.0/) へ自動変換されます。詳細は [LICENSE](LICENSE) を参照してください。

---

## 🙏 Acknowledgments

- [Tiptap](https://tiptap.dev/) — エディタフレームワーク（ProseMirror）
- [Y.js](https://yjs.dev/) / [PartyServer](https://github.com/cloudflare/partykit) — リアルタイム共同編集
- [Better Auth](https://better-auth.com/) — 認証（OAuth / セッション cookie）
- [Hono](https://hono.dev/) — API フレームワーク（Cloudflare Workers 上）
- [Drizzle ORM](https://orm.drizzle.team/) — TypeScript ORM
- [Cloudflare](https://www.cloudflare.com/) — ホスティング

---

<p align="center">
  Made with ❤️ by Saedgewell
</p>
