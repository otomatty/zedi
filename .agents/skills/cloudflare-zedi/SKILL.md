---
name: cloudflare-zedi
description: >
  Zedi 固有の Cloudflare 作業ガイド。作り直したアプリを Worker 1 本
  （Static Assets + Hono + D1 + Durable Objects）で配信する構成、旧リソースの片付け、
  ツールの使い分け・命名・トークンスコープをまとめる。
  Use when working on Cloudflare for Zedi: deploying the app (wrangler.jsonc, D1,
  Durable Objects, secrets, custom domains), cleaning up the old Pages projects and
  DNS records, or reconfiguring CI/CD. Triggers: "Cloudflare", "デプロイ", "D1",
  "Durable Objects", "DNS", "wrangler", "#1088".
---

# Cloudflare for Zedi

Zedi の Cloudflare 作業に着手する前に、**汎用 Cloudflare/Wrangler スキルではなく本スキルで
Zedi 固有の前提**を確認する。汎用知識は古い可能性があるため、数値・API・設定は必ず
`cloudflare-docs` MCP または公式ドキュメントで最新を取得する（retrieval over pre-training）。

_Before any Cloudflare work in Zedi, load this skill for project-specific facts.
Fetch live docs via the `cloudflare-docs` MCP rather than trusting baked-in knowledge._

## 現状（2026-11） / Status

- **常設環境は staging と本番。** 実装と試験はローカルの `wrangler dev` で行う。
- **両環境の Worker はデプロイ済み。** `env.production` は `zedi-app`、`env.staging` は
  `zedi-app-staging`。各 Worker が Static Assets・Hono の API・Better Auth・D1・Durable Objects（共同編集）を持つ。
  独自ドメインの設定は今後行う。`workers_dev` と `preview_urls` は両環境で `false`。
- **D1 は両環境とも作成済み。** 本番は `zedi-app`、staging は `zedi-app-staging`。
  ID は [`wrangler.jsonc`](../../../wrangler.jsonc) にあり、最上位のローカル用 `database_id` だけがプレースホルダー。
- **ドメインの予定** は本番が `zedi-note.app`、staging が `staging.zedi-note.app`。staging は Worker 内の門番（staging gate）で守る。合言葉なしで見られるのはアプリの画面（静的アセット）だけで、API・リアルタイム・テスト用 IdP は合言葉が要る。人はサインイン画面で入れ、機械は `x-staging-gate` ヘッダーで送る。実装は [`src/worker/stagingGate/`](../../../src/worker/stagingGate/) にある。
  Preview（`<名前>.preview.zedi-note.app`）、管理用の Worker、探索的テストは #1157 の残作業。
- **本番データはない。** カットオーバーはドメインをこの Worker に向けるだけで、データ移行や
  デュアルライトはしない。

## 方針（決定済み） / Decisions

- **IaC は `wrangler.jsonc` だけ。** DNS とドメインは Worker の `routes` の
  `custom_domain: true` に内包する。Terraform は使わない。
  _Source of truth = `wrangler.jsonc`; Terraform has been removed._
- **Pages は使わない。** 静的ファイルは Worker の Static Assets で配信する。
- **CI/CD はハイブリッド。** 品質ゲート（lint / vitest / typecheck / workerd 統合テスト /
  スモークテスト）は GitHub Actions。デプロイは [`deploy.yml`](../../../.github/workflows/deploy.yml)。
  `main` への push で staging に自動デプロイし、手動実行では `staging` または `production` を選ぶ（本番は手動だけ）。型チェック、テスト、ビルドの順に実行し、
  `wrangler d1 migrations apply DB --env <env> --remote`、`wrangler deploy --env <env>` の順で反映する。
  staging・本番ともに `main` からのみ実行できる。本番には同じコミットの staging デプロイの成功と Environment `production` の承認が必要。
  _GitHub Actions runs quality gates and deploys staging automatically on pushes to `main`; production is deployed manually from `main` only._
- Durable Objects を持つ Worker では次の制約を前提に設計する（数値・仕様はデプロイ前に公式で再確認）:
  - バージョン URL（プレビュー URL）が作られない。
  - 段階デプロイでは各 DO が 1 つのバージョンに固定される。
  - DO のクラス追加・削除（`migrations`）は通常の `wrangler deploy` が必要。

## アクセス手段の使い分け / Which tool for what

| やりたいこと                           | 使うもの                                                                                                                |
| -------------------------------------- | ----------------------------------------------------------------------------------------------------------------------- |
| R2 / D1 / KV / Worker の一覧・状態確認 | Cloudflare MCP `cloudflare-bindings`（`r2_buckets_list`, `d1_databases_list`, `kv_namespaces_list`, `workers_list` 等） |
| D1 への SQL 実行・確認                 | MCP `d1_database_query`                                                                                                 |
| Worker のログ・メトリクス              | MCP `cloudflare-observability`（`query_worker_observability`）/ `wrangler tail`                                         |
| Cloudflare ドキュメント確認            | MCP `cloudflare-docs` の `search_cloudflare_documentation`                                                              |
| ローカル dev / secret 設定             | リポジトリ直下で `bunx wrangler`（汎用 `wrangler` スキル参照）                                                          |

**重要 / Important:** MCP ツールは呼ぶ前に必ず
`mcps/<server>/tools/<tool>.json` のスキーマを読む。

## 認証 / Auth (一度だけ / one-time)

1. **Cloudflare MCP**: プラグインで Cloudflare に OAuth ログイン。疎通確認は
   「Workers 一覧を取得」→ `workers_list` が返ること。
2. **ローカル Wrangler**: `bunx wrangler whoami`。未ログインなら `wrangler login`、
   またはトークンを env に設定（`CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`）。
   必要スコープは [references/token-scopes.md](references/token-scopes.md)。
3. GitHub の Environment `staging` と `production` にそれぞれ
   `CLOUDFLARE_API_TOKEN`（`zedi-github-deploy`）と `CLOUDFLARE_ACCOUNT_ID` を Secrets として設定する。
   両方の Environment で、デプロイできるブランチを `main` のみに制限する。Cloudflare の API トークンは
   アカウント共通で、staging の Secrets にあるトークンでも本番の Worker と D1 を操作できるため。
   デプロイ後の確認を有効にするには変数 `APP_URL` を設定する。`STAGING_GATE_SECRET` は
   Environment `staging` だけの Secret。

ドメイン・Worker 名・バケット名の固定値は [references/naming.md](references/naming.md)。

## 新しい環境を足すとき / Adding an environment

1. D1 を作り（`wrangler d1 create`）、`wrangler.jsonc` の対象環境にバインディングと実際の ID を設定する。
2. 対象環境の Worker Secrets を登録する（`wrangler secret put BETTER_AUTH_SECRET --env <env>` など）。
   鍵は [`.dev.vars.example`](../../../.dev.vars.example) を参照。`ENVIRONMENT=development` は
   サインインしたユーザーにページの一括投入を許可するため、ローカルに限定する。テスト用 IdP（`TEST_IDP`）は
   staging と Preview に限定する（otomatty/zedi#1156）。
3. ドメインを設定するときは、対象環境の `routes` に `{ "pattern": "<domain>", "custom_domain": true }` を足す。
   常設環境の通常デプロイには上記の `deploy.yml` を使う。
4. [`.github/workflows/deploy.yml`](../../../.github/workflows/deploy.yml) の `workflow_dispatch` にある
   `inputs.environment.options` に新しい環境名を足す。既存の `staging` と `production` は残す。
5. GitHub に同じ名前の Environment を作り、`CLOUDFLARE_API_TOKEN` と `CLOUDFLARE_ACCOUNT_ID` を
   Secrets として設定する。デプロイできるブランチは `main` のみに制限する。

## staging の合言葉 / Staging passphrase

`env.staging` の `STAGING_GATE` は `"required"`。合言葉は次のとおり登録する。

1. 32 文字以上の乱数を作る（例: `openssl rand -base64 48`）。
2. `bunx wrangler secret put STAGING_GATE_SECRET --env staging` で Worker に登録する。
3. 同じ値を GitHub の Environment `staging` の Secret `STAGING_GATE_SECRET` に登録する。
4. 本番には `STAGING_GATE` も `STAGING_GATE_SECRET` も設定しない。

合言葉を替えると、発行済みの Cookie はすべて無効になる。

_On staging, `STAGING_GATE` is `"required"`. Generate at least 32 random characters
(`openssl rand -base64 48`), store that value with
`bunx wrangler secret put STAGING_GATE_SECRET --env staging`, and set the same value
as the GitHub Environment `staging` secret `STAGING_GATE_SECRET`. Set neither `STAGING_GATE`
nor `STAGING_GATE_SECRET` on production. Rotating the passphrase invalidates every issued cookie._

## 旧リソースの片付け / Cleaning up old resources

旧 Pages プロジェクト、旧 DNS レコード、dev の Worker、Terraform Cloud のワークスペース、
GitHub の `TF_API_TOKEN` / `DATABASE_URL` / 旧ビルド用変数は削除済み（#1154）。

## やってはいけないこと / Guardrails

- **Workers / D1 / R2 / KV / DO はすべて `wrangler.jsonc` で管理する。** ダッシュボードで
  作ったリソースは、作業の最後に設定へ反映する。
- **DNS を手作業と Wrangler で二重管理しない。** ドメインは Worker の `custom_domain` に任せ、
  同じ名前の手動レコードは残さない。
- **Secrets をリポジトリに置かない。** Worker の秘密値は `wrangler secret put`、ローカルは
  `.dev.vars`（gitignore）。`.dev.vars.example` には鍵名とコメントのみ。
- D1 のスキーマ変更は [AGENTS.md](../../../AGENTS.md) §DB スキーマ変更に従う
  （`migrations/` と Drizzle スキーマを同じ PR で更新する）。
