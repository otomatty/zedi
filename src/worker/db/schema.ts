import { sql } from "drizzle-orm";
import {
  index,
  integer,
  primaryKey,
  sqliteTable,
  text,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/*
 * Drizzle schema for D1. It mirrors migrations/*.sql (the source of truth that
 * `wrangler d1 migrations apply` runs); the FTS5 table and its triggers live only in SQL.
 * D1 用の Drizzle スキーマ。正本は migrations/*.sql（FTS5 とトリガーは SQL のみ）。
 * `schema.worker.test.ts` checks parity in CI (`app-test`). / CI の `app-test` で `schema.worker.test.ts` が照合する。
 */

const timestamps = {
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
};

export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

export const session = sqliteTable(
  "session",
  {
    id: text("id").primaryKey(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    token: text("token").notNull().unique(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    /** Google サインイン直後は null(2 段階目を終えた時刻)。 */
    secondFactorAt: integer("second_factor_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [index("session_user_id").on(t.userId)],
);

export const account = sqliteTable(
  "account",
  {
    id: text("id").primaryKey(),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: integer("access_token_expires_at", { mode: "timestamp_ms" }),
    refreshTokenExpiresAt: integer("refresh_token_expires_at", { mode: "timestamp_ms" }),
    scope: text("scope"),
    password: text("password"),
    ...timestamps,
  },
  (t) => [index("account_user_id").on(t.userId)],
);

export const verification = sqliteTable(
  "verification",
  {
    id: text("id").primaryKey(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
    ...timestamps,
  },
  (t) => [index("verification_identifier").on(t.identifier)],
);

/** `page_count` はトリガーで維持する(COUNT(*) で数えない)。 */
export const notes = sqliteTable(
  "notes",
  {
    id: text("id").primaryKey(),
    ownerId: text("owner_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    isDefault: integer("is_default", { mode: "boolean" }).notNull().default(false),
    pageCount: integer("page_count").notNull().default(0),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    visibility: text("visibility", { enum: ["private", "unlisted", "public"] })
      .notNull()
      .default("private"),
    color: integer("color"),
  },
  (t) => [
    uniqueIndex("notes_one_default_per_owner")
      .on(t.ownerId)
      .where(sql`${t.isDefault} = 1`),
  ],
);

export const noteMembers = sqliteTable(
  "note_members",
  {
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["viewer", "editor"] }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.noteId, t.userId] }), index("note_members_user").on(t.userId)],
);

/** `seq` は FTS5(external-content)が参照する安定した rowid。TEXT キーの表の素の rowid は VACUUM で変わりうる。 */
export const pages = sqliteTable(
  "pages",
  {
    seq: integer("seq").primaryKey(),
    id: text("id").notNull().unique(),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    title: text("title").notNull(),
    titleKey: text("title_key").notNull().default(""),
    pinnedAt: integer("pinned_at", { mode: "timestamp_ms" }),
    thumbnailUrl: text("thumbnail_url"),
    preview: text("preview").notNull().default(""),
    contentText: text("content_text").notNull().default(""),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    updatedAt: integer("updated_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [
    index("pages_note_recent").on(t.noteId, sql`${t.updatedAt} DESC`, sql`${t.id} DESC`),
    index("pages_note_title_key").on(t.noteId, t.titleKey),
  ],
);

/** 行の挿入は `pages` の AFTER DELETE トリガー（SQL にだけある）が行う。 */
export const deletedPageIds = sqliteTable("deleted_page_ids", {
  id: text("id").primaryKey().notNull(),
  deletedAt: integer("deleted_at").notNull(),
});

// 本体は R2 の `images/<id>`。ノートを消すと行は消え、R2 の物は残る(掃除は未対応)。
export const images = sqliteTable(
  "images",
  {
    id: text("id").primaryKey(),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    uploadedBy: text("uploaded_by")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    contentType: text("content_type").notNull(),
    size: integer("size").notNull(),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [index("images_note").on(t.noteId)],
);

export const pageLinks = sqliteTable(
  "page_links",
  {
    sourcePageId: text("source_page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    targetKey: text("target_key").notNull(),
    targetTitle: text("target_title").notNull(),
    targetId: text("target_id"),
  },
  (t) => [
    primaryKey({ columns: [t.sourcePageId, t.targetKey] }),
    index("page_links_note_target").on(t.noteId, t.targetKey),
    index("page_links_note_target_id").on(t.noteId, t.targetId),
  ],
);

export const pageTags = sqliteTable(
  "page_tags",
  {
    pageId: text("page_id")
      .notNull()
      .references(() => pages.id, { onDelete: "cascade" }),
    noteId: text("note_id")
      .notNull()
      .references(() => notes.id, { onDelete: "cascade" }),
    tagKey: text("tag_key").notNull(),
    tag: text("tag").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.pageId, t.tagKey] }),
    index("page_tags_note_tag").on(t.noteId, t.tagKey),
  ],
);

/** `secret` は暗号化して保存する。`confirmedAt` は最初のコードを入力するまで null。`lastUsedStep` で同じコードの再利用を拒む。 */
export const totpFactors = sqliteTable("totp_factors", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
  lastUsedStep: integer("last_used_step"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /** 最初の要素として登録するとき、この登録で発行した回復コード。 */
  recoveryBatch: text("recovery_batch"),
});

/** SHA-256 ハッシュで保存する。各コードは 1 回だけ使える。 */
export const recoveryCodes = sqliteTable(
  "recovery_codes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** このコードを発行した登録。確定すると、その batch のものだけが残る。 */
    batch: text("batch"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.codeHash] })],
);

/** ユーザーごとの、現在の窓内での 2 段階目の試行回数(総当たり対策)。 */
export const secondFactorAttempts = sqliteTable("second_factor_attempts", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull(),
  windowStartedAt: integer("window_started_at", { mode: "timestamp_ms" }).notNull(),
});

/** `id` は credential ID、`publicKey` は COSE 鍵。 */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull(),
    /** ブラウザが報告した transports の JSON 配列。 */
    transports: text("transports"),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("passkeys_user").on(t.userId)],
);

/** セッションが応答中の WebAuthn チャレンジ。用途ごとに 1 つで、1 回だけ使える。 */
export const webauthnChallenges = sqliteTable(
  "webauthn_challenges",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    purpose: text("purpose", { enum: ["register", "authenticate"] }).notNull(),
    challenge: text("challenge").notNull(),
    /** 最初のパスキーの登録オプションと一緒に発行した回復コード。 */
    recoveryBatch: text("recovery_batch"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.purpose] })],
);

/** day は日本時間の日付(YYYY-MM-DD)。 */
export const aiUsage = sqliteTable(
  "ai_usage",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    day: text("day").notNull(),
    count: integer("count").notNull(),
  },
  (t) => [primaryKey({ columns: [t.userId, t.day] })],
);

/** アカウント削除のとき `room` はページ id、`image` は画像 id を入れる。Cron が消して行も消す。 */
export const purgeQueue = sqliteTable(
  "purge_queue",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    kind: text("kind", { enum: ["room", "image"] }).notNull(),
    target: text("target").notNull(),
    attempts: integer("attempts").notNull().default(0),
    createdAt: integer("created_at").notNull(),
  },
  (t) => [uniqueIndex("purge_queue_kind_target").on(t.kind, t.target)],
);
