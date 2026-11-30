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

/** Better Auth: users. */
export const user = sqliteTable("user", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  email: text("email").notNull().unique(),
  emailVerified: integer("email_verified", { mode: "boolean" }).notNull().default(false),
  image: text("image"),
  ...timestamps,
});

/** Better Auth: sessions (looked up by token from the session cookie). */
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
    /** When the session passed the second step; null right after Google sign-in. */
    secondFactorAt: integer("second_factor_at", { mode: "timestamp_ms" }),
    ...timestamps,
  },
  (t) => [index("session_user_id").on(t.userId)],
);

/** Better Auth: linked accounts (OAuth providers). */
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

/** Better Auth: verification values (OAuth state and the like). */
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

/** Notes: the sharing boundary. `page_count` is maintained by triggers (no COUNT(*) scans). */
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
  },
  (t) => [
    uniqueIndex("notes_one_default_per_owner")
      .on(t.ownerId)
      .where(sql`${t.isDefault} = 1`),
  ],
);

/** Note members other than the owner. */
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

/**
 * Pages. `seq` is the INTEGER PRIMARY KEY (a stable rowid) that the external-content FTS5
 * index references; a plain rowid on a TEXT-keyed table may change on VACUUM.
 * ページ。FTS5 が参照する安定した rowid として `seq` を INTEGER PRIMARY KEY にする。
 */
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

/** Outgoing WikiLinks per page. / ページごとの WikiLink。 */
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
  },
  (t) => [
    primaryKey({ columns: [t.sourcePageId, t.targetKey] }),
    index("page_links_note_target").on(t.noteId, t.targetKey),
  ],
);

/** Tags per page. / ページごとのタグ。 */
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

/**
 * One authenticator app per user. `secret` is encrypted; `confirmedAt` stays null until the
 * user enters a first code, and `lastUsedStep` stops a code from being used twice.
 * 利用者ごとの認証アプリ。秘密鍵は暗号化して保存し、使ったステップを覚えて同じコードを拒む。
 */
export const totpFactors = sqliteTable("totp_factors", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  secret: text("secret").notNull(),
  confirmedAt: integer("confirmed_at", { mode: "timestamp_ms" }),
  lastUsedStep: integer("last_used_step"),
  createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
  /** The recovery codes issued with this enrollment when it is the first factor. */
  recoveryBatch: text("recovery_batch"),
});

/** Recovery codes as SHA-256 hashes; each can be used once. */
export const recoveryCodes = sqliteTable(
  "recovery_codes",
  {
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    codeHash: text("code_hash").notNull(),
    usedAt: integer("used_at", { mode: "timestamp_ms" }),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    /** The enrollment that issued the code; confirming it keeps only its batch. */
    batch: text("batch"),
  },
  (t) => [primaryKey({ columns: [t.userId, t.codeHash] })],
);

/** Attempts at the second step per user within the current window (brute-force limit). */
export const secondFactorAttempts = sqliteTable("second_factor_attempts", {
  userId: text("user_id")
    .primaryKey()
    .references(() => user.id, { onDelete: "cascade" }),
  attempts: integer("attempts").notNull(),
  windowStartedAt: integer("window_started_at", { mode: "timestamp_ms" }).notNull(),
});

/** Passkeys (WebAuthn credentials); `id` is the credential ID, `publicKey` the COSE key. */
export const passkeys = sqliteTable(
  "passkeys",
  {
    id: text("id").primaryKey(),
    userId: text("user_id")
      .notNull()
      .references(() => user.id, { onDelete: "cascade" }),
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull(),
    /** JSON array of transports the browser reported. */
    transports: text("transports"),
    name: text("name").notNull(),
    createdAt: integer("created_at", { mode: "timestamp_ms" }).notNull(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp_ms" }),
  },
  (t) => [index("passkeys_user").on(t.userId)],
);

/** The WebAuthn challenge a session is answering, one per purpose; used once. */
export const webauthnChallenges = sqliteTable(
  "webauthn_challenges",
  {
    sessionId: text("session_id")
      .notNull()
      .references(() => session.id, { onDelete: "cascade" }),
    purpose: text("purpose", { enum: ["register", "authenticate"] }).notNull(),
    challenge: text("challenge").notNull(),
    /** The recovery codes issued with a first passkey's registration options. */
    recoveryBatch: text("recovery_batch"),
    expiresAt: integer("expires_at", { mode: "timestamp_ms" }).notNull(),
  },
  (t) => [primaryKey({ columns: [t.sessionId, t.purpose] })],
);
