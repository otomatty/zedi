# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [1.2.0](https://github.com/otomatty/zedi/compare/zedi-v1.1.0...zedi-v1.2.0) (2026-12-26)


### Features

* create pages from [[ and show editor suggestions inside Japanese text ([#1266](https://github.com/otomatty/zedi/issues/1266)) ([124fa3f](https://github.com/otomatty/zedi/commit/124fa3f51186c159b9d9a08bc6baadddf4982433)), refs [#1262](https://github.com/otomatty/zedi/issues/1262) [#1263](https://github.com/otomatty/zedi/issues/1263) [#1264](https://github.com/otomatty/zedi/issues/1264) [#1265](https://github.com/otomatty/zedi/issues/1265)

## [1.1.0](https://github.com/otomatty/zedi/compare/zedi-v1.0.0...zedi-v1.1.0) (2026-12-11)


### Features

* ask for the staging passphrase on the sign-in page and play one scene per load ([#1254](https://github.com/otomatty/zedi/issues/1254)) ([84e0b45](https://github.com/otomatty/zedi/commit/84e0b45d41a2c5924355d9d2be065cb685e96bf1))
* create, list, rename, recolor, delete and leave notes ([#1240](https://github.com/otomatty/zedi/issues/1240)) ([b7a5fed](https://github.com/otomatty/zedi/commit/b7a5fed9e84ffcdb76c224fd10a5cf068d33bba1))
* declutter the page header ([#1256](https://github.com/otomatty/zedi/issues/1256)) ([055731e](https://github.com/otomatty/zedi/commit/055731eac7c85c0df87700cab1fb3058e1e94908))
* draft pages with Claude from the editor's AI panel ([#1247](https://github.com/otomatty/zedi/issues/1247)) ([9ab17d2](https://github.com/otomatty/zedi/commit/9ab17d2d73b340c035c94329b6dcf81e4ac31057))
* end other sessions when a sign-in method is removed ([#1252](https://github.com/otomatty/zedi/issues/1252)) ([f223c65](https://github.com/otomatty/zedi/commit/f223c65f398a9cf12cf618f786f109469c4364e3))
* insert images in the editor and use the first as the card thumbnail ([#1244](https://github.com/otomatty/zedi/issues/1244)) ([586355a](https://github.com/otomatty/zedi/commit/586355a50028af187102aef9d28a2583b8cbd537))
* let users delete their account after a recent second factor ([#1250](https://github.com/otomatty/zedi/issues/1250)) ([10efb32](https://github.com/otomatty/zedi/commit/10efb3271bde1967dcc6c3b6f7339905790a2af8))
* make recovery codes easier to keep with a dated file and a low-count warning ([#1257](https://github.com/otomatty/zedi/issues/1257)) ([4c94366](https://github.com/otomatty/zedi/commit/4c943667f39f7955b11ba658ba3f97b0e8bb24b1))
* match the staging gate page to the app's sign-in design ([#1249](https://github.com/otomatty/zedi/issues/1249)) ([1e1a368](https://github.com/otomatty/zedi/commit/1e1a368ec6932a3965ce1dc41a6e0e0acaf2b785))
* rename a page from the editor title ([#1255](https://github.com/otomatty/zedi/issues/1255)) ([986fb3d](https://github.com/otomatty/zedi/commit/986fb3df118fd17cf3b38ad89553c4f996a65e7e))
* resolve page connections through WikiLink page IDs ([#1258](https://github.com/otomatty/zedi/issues/1258)) ([72b790e](https://github.com/otomatty/zedi/commit/72b790e7047f2b0fb27bd06b257b258b9a20ef9d))


### Bug Fixes

* add a script to rebuild title keys with the app's normalization ([#1220](https://github.com/otomatty/zedi/issues/1220)) ([21bbfc8](https://github.com/otomatty/zedi/commit/21bbfc8ba958ee1168eac5bd3dd7f2e1117d0265))
* keep image replacement off copies and alt text off stale baselines ([#1246](https://github.com/otomatty/zedi/issues/1246)) ([e2e6f0f](https://github.com/otomatty/zedi/commit/e2e6f0fa15e1310b6e2e09f998ab089c026a28f2))
* keep the image replacement target across collaborative edits ([#1245](https://github.com/otomatty/zedi/issues/1245)) ([99664bf](https://github.com/otomatty/zedi/commit/99664bfb222056dd80471f3a9c78bebd68e6e6d8))
* keep the page name readable in the desktop header ([#1218](https://github.com/otomatty/zedi/issues/1218)) ([21bbfc8](https://github.com/otomatty/zedi/commit/21bbfc8ba958ee1168eac5bd3dd7f2e1117d0265))
* redirect the root to /notes so signed-in users land on their notes ([#1242](https://github.com/otomatty/zedi/issues/1242)) ([84c3fed](https://github.com/otomatty/zedi/commit/84c3fedf8a5f136672721690d49bfd20f65814ef))
* return to the URL being viewed after signing in ([#1219](https://github.com/otomatty/zedi/issues/1219)) ([21bbfc8](https://github.com/otomatty/zedi/commit/21bbfc8ba958ee1168eac5bd3dd7f2e1117d0265))

## [1.0.0](https://github.com/otomatty/zedi/compare/zedi-v0.24.0...zedi-v1.0.0) (2026-12-07)


### ⚠ BREAKING CHANGES

* **app:** require an authenticator app after Google sign-in ([#1160](https://github.com/otomatty/zedi/issues/1160))
* **app:** magic-link sign-in is gone. Copy .dev.vars.example again for the TEST_IDP_* values, and run the dev Worker with both configs (bun run dev:worker).
* the old backend (server/*), its Railway and Pages deploys, Terraform and the browser extension with /api/ext are gone. The API, sign-in and collaborative editing now run in the single Worker in app/.
* there is no desktop build any more. The desktop-only features are gone, and migration 0034 deletes PDF highlights and pdf_local sources.

### Features

* **app:** add note visibility (private, unlisted, public) ([#1211](https://github.com/otomatty/zedi/issues/1211)) ([e111c08](https://github.com/otomatty/zedi/commit/e111c08e65eb2fa7fd9fa5892f03bfa0ca30df4b))
* **app:** add passkeys as a second factor ([#1161](https://github.com/otomatty/zedi/issues/1161)) ([b69e72d](https://github.com/otomatty/zedi/commit/b69e72da391a3b6f03d450e85a177ec9f9df99b3))
* **app:** gate staging behind a passphrase in the Worker ([#1225](https://github.com/otomatty/zedi/issues/1225)) ([d769f19](https://github.com/otomatty/zedi/commit/d769f19d17aa1e94b44a2801962b721b920a563b))
* **app:** manage second-factor methods behind a fresh second step ([#1162](https://github.com/otomatty/zedi/issues/1162)) ([b14d2b9](https://github.com/otomatty/zedi/commit/b14d2b9f9f3055c342483a8fb3f2d2c5787bd87d)), closes [#1156](https://github.com/otomatty/zedi/issues/1156)
* **app:** rebuild the UI on the paper-and-ink design system ([#1222](https://github.com/otomatty/zedi/issues/1222)) ([b757926](https://github.com/otomatty/zedi/commit/b757926f1ba0aee64264b47f790eb34d9b7bf1b8))
* **app:** redesign the sign-in screens and draw the left panel as moving node scenes ([#1229](https://github.com/otomatty/zedi/issues/1229)) ([3c8c094](https://github.com/otomatty/zedi/commit/3c8c094c9dc8860f277ca3d6fcbb1d27e42a1996))
* **app:** require an authenticator app after Google sign-in ([#1160](https://github.com/otomatty/zedi/issues/1160)) ([fc5623c](https://github.com/otomatty/zedi/commit/fc5623c4ecc90fc4837be28ce85af4c377b3a882))
* **app:** sign in with Google or the test IdP, and drop magic links ([#1158](https://github.com/otomatty/zedi/issues/1158)) ([216c9b2](https://github.com/otomatty/zedi/commit/216c9b2f4e2ca3c4340ed7970391f12150ad2857))
* remove the old backend, its deploys, Terraform and the browser extension, and start the rebuilt app in app/ ([0102723](https://github.com/otomatty/zedi/commit/0102723709ae8154d5697056b9d8596aafd268c2))
* remove the Tauri desktop app and add the hono/jsx/dom rebuild PoC ([45ef59d](https://github.com/otomatty/zedi/commit/45ef59d93b1fb231ba2b20f2f796bd4a0beadaeb))


### Bug Fixes

* **app:** keep pages another tab queued when the outbox writes ([#1199](https://github.com/otomatty/zedi/issues/1199)) ([63041a0](https://github.com/otomatty/zedi/commit/63041a0e6d74caf527924dd22ebda807f9be86f8))
* **app:** wait for header re-render in shared-caret smoke check ([#1224](https://github.com/otomatty/zedi/issues/1224)) ([649a1c3](https://github.com/otomatty/zedi/commit/649a1c389e1790c264952e36eef90c94ba7afefd))

## 0.24.0 (2026-06-14)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.23.1...zedi-v0.24.0

## 0.23.1 (2026-06-13)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.23.0...zedi-v0.23.1

## 0.23.0 (2026-06-13)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump gitleaks/gitleaks-action from 2.3.9 to 3.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/1002
* chore(deps): bump @polar-sh/sdk from 0.47.1 to 0.48.0 in /server/api in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/1008
* chore(deps): bump pdfjs-dist from 5.7.284 to 6.0.227 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/1004
* chore(deps): bump @anthropic-ai/sdk from 0.98.1 to 0.100.1 in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/1003
* chore(deps-dev): bump vitest from 4.0.18 to 4.1.0 in /server/hocuspocus in the npm_and_yarn group across 1 directory by @dependabot[bot] in https://github.com/otomatty/zedi/pull/1049


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.22.0...zedi-v0.23.0

## 0.22.0 (2026-05-25)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump the minor-and-patch group with 2 updates by @dependabot[bot] in https://github.com/otomatty/zedi/pull/963
* chore(deps-dev): bump eslint-plugin-jsdoc from 62.9.0 to 63.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/964

## New Contributors
* @cursor[bot] made their first contribution in https://github.com/otomatty/zedi/pull/955

**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.21.0...zedi-v0.22.0

## 0.21.0 (2026-05-19)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.20.0...zedi-v0.21.0

## 0.20.0 (2026-05-18)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump the minor-and-patch group with 2 updates by @dependabot[bot] in https://github.com/otomatty/zedi/pull/800
* chore(deps): bump tauri from 2.11.0 to 2.11.1 in /src-tauri in the cargo group across 1 directory by @dependabot[bot] in https://github.com/otomatty/zedi/pull/822
* chore(deps): bump actions/create-github-app-token from 2 to 3 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/840
* chore(deps): bump @anthropic-ai/sdk from 0.92.0 to 0.95.1 in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/841
* chore(deps-dev): bump @commitlint/cli from 20.5.3 to 21.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/842
* chore(deps): bump react-day-picker from 9.14.0 to 10.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/843
* chore(deps): bump cloudflare/wrangler-action from 3 to 4 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/899
* chore(deps): bump the minor-and-patch group with 2 updates by @dependabot[bot] in https://github.com/otomatty/zedi/pull/900
* chore(deps): bump pdfjs-dist from 4.10.38 to 5.7.284 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/901


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.19.0...zedi-v0.20.0

## 0.19.0 (2026-05-02)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump googleapis/release-please-action from 4 to 5 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/770
* chore(deps): bump @hocuspocus/server from 3.4.4 to 4.0.0 in /server/hocuspocus by @dependabot[bot] in https://github.com/otomatty/zedi/pull/771
* chore(deps): bump @hocuspocus/extension-redis from 3.4.4 to 4.0.0 in /server/hocuspocus by @dependabot[bot] in https://github.com/otomatty/zedi/pull/772
* chore(deps): bump @anthropic-ai/sdk from 0.90.0 to 0.91.1 in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/773
* chore(deps): bump @hocuspocus/provider from 3.4.4 to 4.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/775


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.18.0...zedi-v0.19.0

## 0.18.0 (2026-04-26)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.17.0...zedi-v0.18.0

## 0.17.0 (2026-04-24)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.16.0...zedi-v0.17.0

## 0.16.0 (2026-04-22)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.15.2...zedi-v0.16.0

## 0.15.2 (2026-04-21)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.15.1...zedi-v0.15.2

## 0.15.1 (2026-04-21)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.15.0...zedi-v0.15.1

## 0.15.0 (2026-04-21)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.5...zedi-v0.15.0

## 0.14.5 (2026-04-20)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump @anthropic-ai/sdk from 0.88.0 to 0.90.0 in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/652
* chore(deps): bump uuid from 13.0.0 to 14.0.0 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/653


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.4...zedi-v0.14.5

## 0.14.4 (2026-04-19)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.3...zedi-v0.14.4

## 0.14.3 (2026-04-19)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.2...zedi-v0.14.3

## 0.14.2 (2026-04-15)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump actions/checkout from 4.3.1 to 6.0.2 by @dependabot[bot] in https://github.com/otomatty/zedi/pull/581
* chore(deps): bump @polar-sh/sdk from 0.46.7 to 0.47.0 in /server/api in the minor-and-patch group across 1 directory by @dependabot[bot] in https://github.com/otomatty/zedi/pull/491
* chore(deps): bump @anthropic-ai/sdk from 0.82.0 to 0.88.0 in the minor-and-patch group by @dependabot[bot] in https://github.com/otomatty/zedi/pull/582


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.1...zedi-v0.14.2

## 0.14.1 (2026-04-11)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.14.0...zedi-v0.14.1

## 0.14.0 (2026-04-09)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.13.2...zedi-v0.14.0

## 0.13.2 (2026-04-09)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.13.1...zedi-v0.13.2

## 0.13.1 (2026-04-08)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.13.0...zedi-v0.13.1

## 0.13.0 (2026-04-08)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.12.0...zedi-v0.13.0

## 0.12.0 (2026-04-06)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.11.0...zedi-v0.12.0

## 0.11.0 (2026-04-06)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🔧 Maintenance
* chore(deps): bump @anthropic-ai/sdk from 0.80.0 to 0.82.0 in the npm_and_yarn group across 1 directory by @dependabot[bot] in https://github.com/otomatty/zedi/pull/454


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.10.0...zedi-v0.11.0

## 0.10.0 (2026-04-01)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.9.0...zedi-v0.10.0

## 0.9.0 (2026-03-29)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.8.0...zedi-v0.9.0

## 0.8.0 (2026-03-17)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.7.0...zedi-v0.8.0

## 0.7.0 (2026-03-14)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### 🐛 Bug Fixes
* fix(editor): wikilink 入力補助を閉じた ]] 内では発動させない by @otomatty in https://github.com/otomatty/zedi/pull/348


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.6.1...zedi-v0.7.0

## 0.6.1 (2026-03-13)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.6.0...zedi-v0.6.1

## 0.6.0 (2026-03-12)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.5.0...zedi-v0.6.0

## 0.5.0 (2026-03-10)

<!-- Release notes generated using configuration in .github/release.yml at main -->



**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.4.0...zedi-v0.5.0

## 0.4.0 (2026-03-09)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### ✨ Features
* feat: move ui components to @zedi/ui package by @otomatty in https://github.com/otomatty/zedi/pull/269


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.3.0...zedi-v0.4.0

## 0.3.0 (2026-03-08)

<!-- Release notes generated using configuration in .github/release.yml at main -->

## What's Changed
### ✨ Features
* feat: 画像アップロード時にクライアント側で WebP 変換 (fix #256) by @otomatty in https://github.com/otomatty/zedi/pull/257
* feat(admin): AIモデル管理UI拡張 (#218) by @otomatty in https://github.com/otomatty/zedi/pull/255
### 🐛 Bug Fixes
* feat(editor): wiki link 作成ダイアログの差し替え・無限ループ修正・単体/E2E テスト追加 by @otomatty in https://github.com/otomatty/zedi/pull/254


**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.2.2...zedi-v0.3.0

## 0.2.2 (2026-03-07)

<!-- Release notes generated using configuration in .github/release.yml at main -->

**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.2.1...zedi-v0.2.2

## 0.2.1 (2026-03-07)

<!-- Release notes generated using configuration in .github/release.yml at main -->

**Full Changelog**: https://github.com/otomatty/zedi/compare/zedi-v0.2.0...zedi-v0.2.1

## [0.2.0](https://github.com/otomatty/zedi/compare/zedi-v0.1.0...zedi-v0.2.0) (2026-03-07)

### Highlights

- **管理画面**: 管理者向けダッシュボード（`admin/`）を新規追加。AI モデル管理などの管理機能を提供
- **Release Please**: Conventional Commits に基づく自動バージョニング・リリースフローを導入
- **Railway 移行**: インフラを AWS から Railway へ移行し、デプロイ・運用を簡素化
- **Cloudflare DNS**: Terraform による Cloudflare DNS 管理を追加

### Features

- 管理画面の基盤実装（認証・レイアウト・AI モデル管理）
- Release Please によるバージョニングと設定画面でのバージョン表示
- Railway 向け CI/CD ワークフロー（dev / prod）
- Terraform による Cloudflare DNS レコード管理
- ヘッダー AI ボタンのグラデーションスタイル改善

### Bug Fixes

- dev 環境の OAuth state mismatch を解消
- クロスオリジン API のサムネイル 401 エラーを修正
- ノート API の members/pages エンドポイント不一致を修正
- Cloudflare Wrangler Action の依存関係エラーを修正

### Infrastructure

- Node.js バージョンを 24 に更新
- Cloudflare Terraform（dev / prod / shared）ワークフロー追加
- GitHub ブランチ保護ルールの設定

## [0.1.0](https://github.com/otomatty/zedi/releases/tag/zedi-v0.1.0) (2026-02-23)

Zedi の初回リリース（Phase A Web App）。ナレッジをリンクで繋ぎ、AI で足場を生成するノート／ウィキアプリのコア機能を提供します。

### コア体験

- **ページエディタ** — Tiptap ベースのリッチエディタ。Markdown ショートカット、見出し・リスト・コードブロック・画像対応
- **WikiLink** — `[[ページ名]]` による相互リンク、オートコンプリート、Ghost Link（未作成リンクの自動ページ生成）
- **ノート（ノートブック）** — ページのまとまり。公開/非公開、メンバー招待・権限、ノート単位の設定

### AI 機能

- **Wiki Generate** — キーワードから解説と関連リンク付きテキストを生成
- **AI チャット** — ページ文脈を踏まえたチャット、複数プロバイダー（OpenAI / Anthropic / Google）と自前 API キー対応

### 同期・協調・ストレージ

- **リアルタイム同期** — Hocuspocus + Yjs による複数クライアントの同時編集
- **画像ストレージ** — S3 互換・Google Drive・GitHub を選択可能（設定画面で構成）
- **認証** — better-auth によるサインイン（メール・OAuth 等）、オンボーディング・クイックツアー

### その他

- **グローバル検索** — ページ・ノートの全文検索
- **Web クリッピング** — ブラウザ拡張や URL から記事をページとして取り込み（Readability）
- **サブスク・寄付** — Polar による Pro プラン・寄付、一般/AI/ストレージ設定
- **多言語** — 日本語・英語の UI
