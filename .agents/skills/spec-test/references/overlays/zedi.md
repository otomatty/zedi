# Zedi overlay / Zedi オーバーレイ

Rules merged by spec-test / test-inventory when `project_profile.overlay: zedi`.
`project_profile.overlay: zedi` のとき spec-test / test-inventory がマージする規約。

## Detection / 検出

- Repository root contains `AGENTS.md` and `bun.lock` / `bun.lockb`, or set `overlay: zedi`
- リポジトリルートに `AGENTS.md` と `bun.lock` / `bun.lockb` がある、または `overlay: zedi` を指定

## test_placement

| スコープ | テスト配置                                                                              | 見本探索                     |
| -------- | --------------------------------------------------------------------------------------- | ---------------------------- |
| `app/`   | 実装と同階層。workerd 上の統合テストは `*.worker.test.ts`、Node 専用は `*.node.test.ts` | 同ディレクトリの `*.test.ts` |
| ブラウザ | `app/scripts/smoke.mjs`（`cd app && bun run smoke`）                                    | —                            |

## コマンド（profile 未設定時のデフォルト）

| スコープ | test_run_command                                                                        | coverage_command    |
| -------- | --------------------------------------------------------------------------------------- | ------------------- |
| `app/`   | `cd app && bunx vitest run <path>`（workerd 統合は `--config vitest.config.worker.ts`） | 同左 + `--coverage` |
| ブラウザ | `cd app && bun run smoke`（先に `bun run build`）                                       | —                   |

## Mutation

- Stryker の対象は `app/` のみ。差分実行は `cd app && bun run test:mutation:changed`。
- スコープ確認は `cd app && bun run test:mutation:changed:list`。
- 対象外の `INTEGRATION_ONLY`（`app/scripts/mutation/targets.mjs`）は `verification_level: B`（統合テストかスモークテスト + §5）。

## モックヘルパー（example 探索キーワード）

- `app/` の API: `*.worker.test.ts`（`cloudflare:test` の `SELF.fetch`）
- フロント: 既存 test の `render` ラッパー

## ドキュメント

- TDD 方針: ルート `AGENTS.md`
- Mutation 差分実行: [`stryker-mutation-diff`](../../../stryker-mutation-diff/SKILL.md) と [`app/scripts/mutation/`](../../../../../app/scripts/mutation/)

## コメント

文書コメント（JSDoc / TSDoc）は基本書かない。コメントは、コードやテストから読み取れない理由・制約・落とし穴だけを短く日本語で書く（`AGENTS.md`）。
