---
agent: "agent"
description: "新機能を設計・実装する"
argument-hint: "実装する機能の概要"
---

# 新機能の実装

機能: $ARGUMENTS

## 手順

1. **要件の整理**: 目的、スコープ、受け入れ基準を明確化
2. **設計**: コンポーネント、フック、API、データモデルを洗い出す
3. **実装** - 技術スタック:
   - フロントエンド: `hono/jsx/dom`, TypeScript（`app/src/client`）
   - データ取得: TanStack Query core
   - バックエンド: Hono, Drizzle ORM, D1, Durable Objects（`app/src/worker`）
   - エディタ: Tiptap 3, Y.js
4. **テスト**: Vitest でユニットテスト、ブラウザの確認は `(cd app && bun run smoke)`
5. **検証**: `bun run lint` と `(cd app && bun run test)` を実行
6. **コミット**: Conventional Commits 形式 `feat: 機能の説明`
