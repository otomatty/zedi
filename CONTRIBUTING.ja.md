> **言語:** [English](CONTRIBUTING.md) | 日本語

# Zedi へのコントリビューション

このガイドでは、プロジェクトへの貢献方法について説明します。

## 📋 Table of Contents

- [Contributing to Zedi](#contributing-to-zedi)
  - [📋 Table of Contents](#-table-of-contents)
  - [Code of Conduct](#code-of-conduct)
  - [Getting Started](#getting-started)
    - [1. リポジトリをフォーク](#1-リポジトリをフォーク)
    - [2. ローカルにクローン](#2-ローカルにクローン)
    - [3. 依存関係をインストール](#3-依存関係をインストール)
    - [4. 開発サーバーを起動](#4-開発サーバーを起動)
    - [5. upstream を設定](#5-upstream-を設定)
  - [Development Workflow](#development-workflow)
    - [ブランチ命名規則](#ブランチ命名規則)
    - [開発フロー](#開発フロー)
  - [Pull Request Process](#pull-request-process)
    - [PR を作成する前に](#pr-を作成する前に)
    - [PR テンプレート](#pr-テンプレート)
    - [レビュープロセス](#レビュープロセス)
  - [Coding Standards](#coding-standards)
    - [TypeScript](#typescript)
    - [コンポーネント](#コンポーネント)
    - [ファイル構成](#ファイル構成)
    - [スタイリング](#スタイリング)
  - [Commit Message Guidelines](#commit-message-guidelines)
    - [フォーマット](#フォーマット)
    - [Type](#type)
    - [例](#例)
  - [Reporting Bugs](#reporting-bugs)
    - [Issue に含める情報](#issue-に含める情報)
    - [テンプレート](#テンプレート)
  - [Suggesting Features](#suggesting-features)
    - [提案に含める情報](#提案に含める情報)
  - [Questions?](#questions)

---

## Code of Conduct

このプロジェクトでは、すべての参加者に対して敬意を持ち、インクルーシブな環境を維持することを求めています。ハラスメントや差別的な行為は許容されません。

---

## Getting Started

### 1. リポジトリをフォーク

GitHub 上でこのリポジトリをフォークしてください。

### 2. ローカルにクローン

```bash
git clone https://github.com/<your-username>/zedi.git
cd zedi
```

### 3. セットアップ

```bash
# セットアップスクリプトを実行（推奨）
bun run init

# または手動で
bun install
(cd app && bun install)
bun run setup:agent-mirrors
```

lint/build を省略して再実行する場合（ミラーや依存関係のみ）:

```bash
SKIP_BUILD=1 bun run init
# または: bun run init --skip-build
```

#### エージェントスキル移行（既存クローン）

`.agents/` 正本化以前にクローンした環境では、`.claude/skills/` や `.cursor/skills/` が junction/symlink ではなく **実ディレクトリ** のまま残っていることがあります。`bun run init` / `bun run setup:agent-mirrors` は、削除するまで移行手順を表示して停止します:

```bash
git pull
rm -rf .claude/skills .claude/agents .cursor/skills .cursor/agents
bun run setup:agent-mirrors
```

正本は `.agents/`（Git 追跡）です。`.claude/` は Claude Code 設定用のローカル専用で、上記ミラーパスだけが再生成されます。

### 4. upstream を設定

```bash
git remote add upstream https://github.com/otomatty/zedi.git
```

### 5. アプリを起動

```bash
cd app
cp .dev.vars.example .dev.vars   # `bun run init` が作成済みなら不要
bun run db:migrate
bun run build
bun run dev:worker               # http://localhost:8787
```

---

## Development Workflow

### ブランチ命名規則

| Type          | Format                                                                                                   | Example                 |
| ------------- | -------------------------------------------------------------------------------------------------------- | ----------------------- |
| Feature       | `feature/description`                                                                                    | `feature/add-backlinks` |
| Bug Fix       | `fix/description`                                                                                        | `fix/search-crash`      |
| Refactor      | `refactor/description`                                                                                   | `refactor/editor-hooks` |
| Documentation | `chore/description` または `documentation/description`（`docs/` はフォルダ名と誤解されやすいため避ける） | `chore/update-readme`   |

### 開発フロー

> 📖 **ブランチ・PR・マージ方法**: ルートの [AGENTS.md](./AGENTS.md) を参照してください。

1. **main ブランチから最新を取得**

   ```bash
   git fetch origin
   git checkout main
   git pull origin main
   ```

2. **機能ブランチを作成**

   ```bash
   git checkout -b feature/your-feature
   ```

3. **変更を実装**
   - コードを書く
   - テストを追加
   - ドキュメントを更新（英語正本 + 該当する場合は `.ja.md` ペア — [AGENTS.md](./AGENTS.md) の「公開入口 Markdown」参照）

4. **テストとコード品質チェック**

   ```bash
   # アプリ: 型チェック・単体テスト・workerd の統合テスト・ビルド
   (cd app && bun run typecheck && bun run test && bun run build)

   # アプリ: ブラウザのスモークテスト（上のビルドが必要）
   (cd app && bun run smoke)

   # Lint
   bun run lint

   # コードフォーマット
   bun run format

   # フォーマットチェック（CI で実行されるのと同じ）
   bun run format:check
   ```

   > **Note:** コミット時に [husky](https://typicode.github.io/husky/) + [lint-staged](https://github.com/lint-staged/lint-staged) が自動的にリント・フォーマットを実行します。
   > コミットメッセージは [Conventional Commits](https://www.conventionalcommits.org/) に従う必要があります（[commitlint](https://commitlint.js.org/) で検証）。

5. **コミットしてプッシュ**

   ```bash
   git add .
   git commit -m "feat: add backlinks feature"
   git push origin feature/your-feature
   ```

6. **Pull Request を作成**
   - ベースブランチ: `main`
   - CIが自動的に実行され、すべてのチェックが通ることを確認

---

## Pull Request Process

### PR を作成する前に

- [ ] テストがすべてパスすることを確認
- [ ] Lint エラーがないことを確認
- [ ] 関連する Issue があればリンク
- [ ] 必要に応じてドキュメントを更新（英語正本 + 該当する場合は `.ja.md` ペア）

### PR テンプレート

```markdown
## 概要

変更内容の簡単な説明

## 変更点

- 変更点 1
- 変更点 2

## テスト方法

この変更をテストする手順

## スクリーンショット（UI 変更がある場合）

## 関連 Issue

Closes #123
```

### レビュープロセス

1. PR を作成すると、メンテナーがレビューします
2. フィードバックがあれば対応してください
3. 承認されたらマージされます

---

## Coding Standards

### TypeScript

- 型定義を明示的に行う
- `any` の使用は避ける
- 関数には戻り値の型を指定

```typescript
// ✅ Good
function getPage(id: string): Page | undefined {
  return pages.find((p) => p.id === id);
}

// ❌ Bad
function getPage(id) {
  return pages.find((p) => p.id === id);
}
```

### コンポーネント

- クライアントは `hono/jsx/dom` の関数コンポーネントを使用（React は使わない）
- ロジックは `use*` フックか `lib/` のモジュールに分離
- Props には明示的な型定義

```typescript
// ✅ Good
export interface PageCardProps {
  href: string;
  title: string;
}

export function PageCard({ href, title }: PageCardProps): JSX.Element {
  return <a href={href}>{title}</a>;
}
```

### ファイル構成

```
app/src/
├── client/
│   ├── ui/        # 共有コンポーネント（PascalCase.tsx。テストは同階層）
│   ├── pages/     # ルートごとに *Page.tsx
│   ├── editor/
│   └── lib/       # コンポーネント以外のロジック
├── worker/        # Hono の API・Durable Objects・認証・D1
└── shared/        # client と worker の共有コード
```

### スタイリング

- 素の CSS を使用。デザイントークンは `app/src/client/styles.css`
- `app/src/client/ui/` のコンポーネントを再利用
- カスタムスタイルは最小限に

---

## Commit Message Guidelines

[Conventional Commits](https://www.conventionalcommits.org/) に従います。

### フォーマット

```
<type>(<scope>): <description>

[optional body]

[optional footer]
```

### Type

| Type       | Description                                          |
| ---------- | ---------------------------------------------------- |
| `feat`     | 新機能                                               |
| `fix`      | バグ修正                                             |
| `docs`     | ドキュメントのみの変更                               |
| `style`    | コードの意味に影響しない変更（空白、フォーマット等） |
| `refactor` | バグ修正でも機能追加でもないコード変更               |
| `perf`     | パフォーマンス改善                                   |
| `test`     | テストの追加・修正                                   |
| `chore`    | ビルドプロセスやツールの変更                         |

### 例

```bash
feat(editor): add WikiLink autocomplete
fix(search): resolve crash on empty query
docs(readme): update installation instructions
refactor(hooks): simplify usePageQueries
```

---

## Reporting Bugs

バグを見つけた場合は、Issue を作成してください。

### Issue に含める情報

1. **概要** — 何が問題か
2. **再現手順** — 問題を再現する方法
3. **期待する動作** — どう動作すべきか
4. **実際の動作** — 実際に何が起きたか
5. **環境**
   - OS とバージョン
   - ブラウザとバージョン
   - Zedi のバージョン
6. **スクリーンショット** — 可能であれば

### テンプレート

```markdown
## バグの概要

検索結果をクリックしてもページが開かない

## 再現手順

1. Cmd+K で検索を開く
2. 「テスト」と入力
3. 検索結果をクリック

## 期待する動作

クリックしたページが開く

## 実際の動作

何も起きない

## 環境

- OS: macOS Sonoma 14.2
- Browser: Chrome 120
- Zedi: v0.1.0

## スクリーンショット

[スクリーンショットをここに貼り付け]
```

---

## Suggesting Features

新機能のアイデアがあれば、Issue を作成してください。

### 提案に含める情報

1. **概要** — 何を追加したいか
2. **動機** — なぜこの機能が必要か
3. **詳細** — 機能の詳しい説明
4. **代替案** — 検討した他の方法

---

## Questions?

質問がある場合は、Issue を作成するか、Discussions でお気軽にお問い合わせください。

---

Thank you for contributing to Zedi! 🎉
