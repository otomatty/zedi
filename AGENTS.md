# Zedi - AI Agent Guidelines

## テスト駆動開発（必守） / TDD (mandatory)

Zedi は **TDD を徹底**する。実装を先に書いてテストを後付けしない。

### サイクル / Cycle

1. **Red** — 期待する振る舞いを表すテストを書き、失敗することを確認する。
2. **Green** — そのテストを通す最小実装だけを書く。
3. **Refactor** — テストを緑のまま整理する。振る舞い変更はテストを先に直す。

### 仕様とコメント / Specs and comments

- 仕様は**コードそのもの（名前・型）とテスト**で示す。文書コメント（JSDoc / TSDoc）は基本書かない。
- コメントは、コードやテストから読み取れないこと（理由、制約・不変条件、落とし穴、回避策とその Issue 番号）だけを、短く日本語で書く。

### 禁止事項 / Do not

- 実装を読んで期待値を合わせる「写し絵テスト」（バグを仕様として固定化する）。
- テスト失敗時に、根拠なく期待値だけを実装に合わせて書き換えること。

### 品質指標 / Quality metrics

| 指標                           | 方針                                                                                                                                                                                                                                                                                                                                 |
| ------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Mutation score（第一指標）** | Stryker の対象は `src/`。全体実行はせず、変わった実装と、変わったテストの対応先の実装だけを実行する（PR の `app-mutation` や手元の `test:mutation:changed`）。Job Summary に結果を出す。目標は 85% 以上（`thresholds.high`）。スコアでは失敗させない。                                                                               |
| **行カバレッジ**               | 80% 以上を目標。単体テストが読み込まないファイル（`scripts/mutation/targets.mjs` の `INTEGRATION_ONLY`）は、workerd の統合テストかブラウザのスモークテスト（`bun run smoke`）と強いアサーションで担保。                                                                                                                              |
| **CI**                         | PR の `app-mutation` は、変わった実装と、変わったテストの対応先の実装を実行する（中身の変わらない移動・名前変更と削除は対象にしない）。対象がなければスキップし、必須チェックにはしない（`continue-on-error`）。Job Summary と artifact に結果を出し、スコアでは失敗させない（`thresholds.break: null`）。定期的な全体実行はしない。 |

### コマンド / Commands

コマンドはリポジトリ直下で実行する（`bun install` が先）。

```bash
(bun run typecheck)   # client / worker / Node テストの型チェック
(bun run test)        # 単体（Node・happy-dom）+ workerd の統合テスト
(bun run build)       # SPA のビルド
(bun run smoke)       # ブラウザのスモークテスト（ビルド後。空の D1 でサインインからサインアウトまで）

(bun run test:mutation:changed)          # 変更された実装と、変更されたテストの対応先。対象がなければ正常終了
STRYKER_DIFF_BASE=main bun run test:mutation:changed # main との差分
(bun run test:mutation:changed:list)     # 変更された対象の一覧
(bun run mutation:report:summary)        # reports/mutation/mutation.json の Markdown 要約
(bun run mutation:report:summary -- --stdout-only) # 標準出力だけに要約
bunx stryker run --mutate src/client/lib/outbox.ts) # 1 ファイルだけ試す
```

Lint・整形・文書・リポジトリ運用のコマンド:

```bash
bun run lint            # Oxlint
bun run format:check    # Oxfmt（整形は bun run format）
bun run docs:check-pairs
```

- Mutation は `src/` のみ。差分実行は [`stryker-mutation-diff`](.agents/skills/stryker-mutation-diff/SKILL.md) を参照。
- `INTEGRATION_ONLY` のファイルは workerd の統合テストかブラウザのスモークテストで確かめ、アサーション強度で検証する。

### エージェント用パイプライン / Agent test pipeline

新規・既存モジュールのテスト強化は次を使う（詳細は `.agents/skills/README-test-pipeline.md`）:

| スキル           | 用途                                                                          |
| ---------------- | ----------------------------------------------------------------------------- |
| `test-inventory` | ギャップ分析・優先順位（テストは書かない）                                    |
| `spec-test`      | 仕様抽出 → **実装を読まない**テスト設計 → Mutation / アサーション検証         |
| サブエージェント | `spec-extractor` / `test-designer` / `mutation-verifier`（`.agents/agents/`） |

`spec-test` の Zedi overlay（`overlay: zedi`）がテスト配置・コマンド・Mutation 範囲の正。  
_Overlay: `.agents/skills/spec-test/references/overlays/zedi.md`._

### テスト配置 / Test placement

| スコープ   | 配置                                                                                                    |
| ---------- | ------------------------------------------------------------------------------------------------------- |
| `src/`     | 実装と同階層。workerd 上の統合テストは `*.worker.test.ts`、Node でしか動かないテストは `*.node.test.ts` |
| ブラウザ   | `scripts/smoke.mjs`（`bun run smoke`）                                                                  |
| `scripts/` | `scripts/**/*.test.mjs`（`bun run test`）                                                               |

---

## 技術スタック / Stack

- **アプリ本体**: リポジトリ直下（`src/`）。`hono/jsx/dom` のクライアント、Hono の API、Better Auth、D1、Durable Objects（共同編集）を Cloudflare Worker 1 本で配信する。詳細は [`docs/architecture.ja.md`](docs/architecture.ja.md)、構成を決めた検証は [`docs/verification.ja.md`](docs/verification.ja.md)
- **ランタイム**: Bun（Node ≥ 24 / Bun ≥ 1）
- **対応プラットフォーム**: Web アプリ（PWA）のみ。Tauri のデスクトップ版は廃止済み
- **Lint / Format**: Oxlint（`.oxlintrc.json`）, Oxfmt（`.oxfmtrc.json`）
- **テスト**: Vitest（単体と workerd の統合）, Playwright（`scripts/smoke.mjs` のスモークテスト）, Stryker
- **インフラ**: **Cloudflare**（Workers / Static Assets / R2 / D1・KV 等。Issue [#1088](https://github.com/otomatty/zedi/issues/1088)）。構成の正本は `wrangler.jsonc`。**Railway・Terraform は使用しない**（どちらも削除済み）。品質ゲートは GitHub Actions、デプロイは `wrangler deploy`。詳細は [`.agents/skills/cloudflare-zedi/SKILL.md`](.agents/skills/cloudflare-zedi/SKILL.md)。

---

## ディレクトリ構成 / Layout

```
src/client/          # hono/jsx/dom のクライアント（pages/ ui/ editor/ lib/ markdown/ sw/）
src/worker/          # Hono の API・Durable Objects・認証（db/ services/ secondFactor/ realtime/ など）
src/shared/          # client と worker が共有するコード
src/testIdp/         # Google の代わりになるテスト用 IdP の Worker
migrations/          # D1 のマイグレーション（SQL）
docs/                # アーキテクチャ・検証・運用の文書
scripts/             # smoke・measure・mutation、init・文書の対チェック・エージェントのミラー
.agents/             # Agent Skills / サブエージェント正本（`bun run init` でミラー）
```

アプリのコード・`package.json`・`bun.lock`・`wrangler.jsonc` はリポジトリ直下にある（workspace なし）。

### 命名規則 / Naming

このリポジトリで守られている規則（ほかは作らない）:

- ファイル: コンポーネント `PascalCase.tsx`（`src/client/ui/`・`src/client/pages/`）、フック `use*.ts(x)`（例: `usePopover.ts`）、それ以外 `camelCase.ts`。
- ページのコンポーネントは `*Page.tsx`。
- テストは実装と同階層（`foo.ts` → `foo.test.ts`）。接尾辞は上の「テスト配置」。
- 同一ドメインのファイルが増えたら `camelCase` のサブディレクトリにまとめる（例: `src/worker/secondFactor/`、`src/client/lib/authScene/`）。

---

## ワークスペースとデプロイ / Workspaces & deploy

### 方針 / Policy（Cloudflare）

- **配信**: Worker 1 本（Static Assets + API + D1 + Durable Objects）。Pages は使わない（Railway・Terraform は削除済み）。
- **構成の正本**: `wrangler.jsonc`。DNS とドメインも Worker の `custom_domain` で管理する。
- **CI/CD**: lint / test / typecheck は GitHub Actions。デプロイは [`deploy.yml`](.github/workflows/deploy.yml)。`main` への push で staging に自動デプロイし、本番は手動で実行して `production` を選ぶ。
- **ドメインの切り替え**: 本番データがないので移行はせず、ドメインをこの Worker に切り替える。手順は `cloudflare-zedi` スキルと [#1088](https://github.com/otomatty/zedi/issues/1088) を正とする。
- Cloudflare 作業時は汎用 Cloudflare 知識より **[`.agents/skills/cloudflare-zedi/SKILL.md`](.agents/skills/cloudflare-zedi/SKILL.md)** を先に読む。

### 現状 / Current

- アプリはリポジトリ直下にあり、`package.json` と `bun.lock` は 1 つだけ（workspace なし）。`bun install` でアプリの依存に加えコミット規約・Git フック・Oxlint・Oxfmt も入る。
- 現行アプリ（`src/`・`admin/`・`packages/*`・`e2e/` と旧バックエンド）は削除済み。以前のコードはコミット `d523a97` で読める。
- アプリは以前 `app/` にあったが、リポジトリ直下へ移した（古いコミットや Issue の `app/…` は直下のパスに読み替える）。
- CI: `lint` ジョブ（整形・文書の対・Oxlint）、`app-test`（型チェック・単体・workerd 統合・ビルド）、`app-smoke`（ブラウザのスモークテスト）、`app-mutation`（PR で変わった対象だけ）、`security`。
- **デプロイ**: staging は `main` への push で `deploy.yml` が自動デプロイする（手動実行でも選べる）。本番は `main` から `deploy.yml` を手動で実行してデプロイする。本番は同じコミットの staging デプロイが成功済みで、GitHub の Environment `production` の承認を受けた場合だけ実行できる。

---

## DB スキーマ変更（必読） / Database schema changes

- DB は D1 だけ。**正本は `migrations/NNNN_*.sql`**（`wrangler d1 migrations apply`）。
- **Drizzle のスキーマ（`src/worker/db/schema.ts`）と SQL は常に対**。表や列を変えたら同じ PR で SQL を追加する。FTS5 とトリガーは SQL にだけある。  
  _Skipping this caused production 500s in PR #728（旧 API で）._
- `src/worker/db/schema.worker.test.ts` が CI の `app-test` で照合する。FTS5 の仮想表とトリガーは比較対象外。
- 適用済みのマイグレーションは書き換えず、新しいファイルを足す。
- **新しい表を足すときは、置き場所を [`docs/architecture.ja.md`](docs/architecture.ja.md) の「表の置き場所と分割の基準」に従って決める。** 2 文字以下の語の検索は最近の 1,000 ページに限る（同じ節）。

---

## ブランチ・PR・マージ / Branch, PR, merge

- **ブランチ**: `feature/…`, `fix/…`, `hotfix/…`, `chore/…`（Issue なら `feature/123` 等）。
- **PR タイトル**: Conventional Commits で変更内容を表す（無関係な定型文禁止）。Cloud Agent 起動時も同様に指示。
- 長く残すブランチは `main` のみ。作業ブランチは `main` から切り、PR は `main` に向ける。マージは **Squash and merge**。
