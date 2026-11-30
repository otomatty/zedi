import type {
  MemberListResponse,
  NoteListResponse,
  NoteRole,
  NoteSummary,
  NoteVisibility,
} from "../../shared/types";

import { getNoteAccess } from "./access";
import { addCost, firstWithCost, type D1Cost } from "./cost";

export type { NoteRole };

/** Note details returned by the API. / API が返すノートの詳細。 */
interface NoteDetail {
  id: string;
  title: string;
  visibility: NoteVisibility;
  role: NoteRole;
}

/** Lists the caller's own and shared notes. / 所有・参加しているノートを一覧する。 */
export async function listNotes(
  db: D1Database,
  userId: string,
  cost: D1Cost,
): Promise<NoteListResponse> {
  const result = await db
    .prepare(
      `SELECT n.id, n.title, CASE WHEN n.owner_id = ?1 THEN 'owner' ELSE m.role END AS role,
              n.visibility, n.page_count AS pageCount, n.is_default AS isDefault, u.name AS ownerName
       FROM notes n JOIN user u ON u.id = n.owner_id
       LEFT JOIN note_members m ON m.note_id = n.id AND m.user_id = ?1
       WHERE n.owner_id = ?1 OR m.user_id IS NOT NULL
       ORDER BY (n.owner_id = ?1) DESC, (n.owner_id = ?1 AND n.is_default = 1) DESC, n.title, n.id`,
    )
    .bind(userId)
    .all<Omit<NoteSummary, "isDefault"> & { isDefault: number }>();
  addCost(cost, result.meta);
  return { items: result.results.map((row) => ({ ...row, isDefault: row.isDefault === 1 })) };
}

/** Returns the owner followed by current members. / オーナーに続けて現在のメンバーを返す。 */
export async function listMembers(
  db: D1Database,
  noteId: string,
  cost: D1Cost,
): Promise<MemberListResponse> {
  const result = await db
    .prepare(
      `SELECT userId, name, email, role FROM (
         SELECT u.id AS userId, u.name, u.email, 'owner' AS role
         FROM notes n JOIN user u ON u.id = n.owner_id WHERE n.id = ?1
         UNION ALL
         SELECT u.id AS userId, u.name, u.email, m.role
         FROM note_members m JOIN notes n ON n.id = m.note_id JOIN user u ON u.id = m.user_id
         WHERE m.note_id = ?1 AND m.user_id <> n.owner_id
       ) ORDER BY (role = 'owner') DESC, name, userId`,
    )
    .bind(noteId)
    .all<MemberListResponse["items"][number]>();
  addCost(cost, result.meta);
  return { items: result.results };
}

/**
 * Changes an existing member's role or deletes their membership.
 * 既存メンバーの権限を更新するか、メンバーから外す。
 */
export async function changeMember(
  db: D1Database,
  noteId: string,
  memberId: string,
  role: "editor" | "viewer" | null,
  cost: D1Cost,
): Promise<boolean> {
  const statement =
    role === null
      ? db
          .prepare("DELETE FROM note_members WHERE note_id = ?1 AND user_id = ?2")
          .bind(noteId, memberId)
      : db
          .prepare("UPDATE note_members SET role = ?3 WHERE note_id = ?1 AND user_id = ?2")
          .bind(noteId, memberId, role);
  const result = await statement.run();
  addCost(cost, result.meta);
  return result.meta.changes > 0;
}

/**
 * Returns the note details and the caller's role when they can read it.
 * 閲覧できるノートの詳細と、リクエストしたユーザーの権限を返す。
 */
export async function getNote(
  db: D1Database,
  userId: string,
  noteId: string,
): Promise<NoteDetail | null> {
  const access = await getNoteAccess(db, userId, noteId);
  if (!access) return null;
  const { title, visibility, role } = access;
  return { id: access.noteId, title, visibility, role };
}

/**
 * Updates visibility while the note still belongs to the caller.
 * 呼び出し元がノートのオーナーである場合に公開範囲を更新する。
 */
export async function setNoteVisibility(
  db: D1Database,
  ownerId: string,
  noteId: string,
  visibility: NoteVisibility,
): Promise<boolean> {
  const updated = await db
    .prepare("UPDATE notes SET visibility = ?1 WHERE id = ?2 AND owner_id = ?3 RETURNING id")
    .bind(visibility, noteId, ownerId)
    .first<{ id: string }>();
  return updated !== null;
}

/**
 * Creates the user's default note; a partial unique index keeps it to one per user.
 * ユーザーの既定ノートを作る（部分ユニーク索引で 1 人 1 つに制限）。
 */
export async function createDefaultNote(db: D1Database, userId: string): Promise<void> {
  await db
    .prepare(
      "INSERT INTO notes (id, owner_id, title, is_default, created_at) VALUES (?1, ?2, 'マイノート', 1, ?3) ON CONFLICT DO NOTHING",
    )
    .bind(crypto.randomUUID(), userId, Date.now())
    .run();
}

/**
 * Returns the id of the user's default note, creating it if missing.
 * 既定ノートの ID を返す（なければ作る）。
 */
export async function getDefaultNoteId(
  db: D1Database,
  userId: string,
  cost?: D1Cost,
): Promise<string> {
  const find = () =>
    firstWithCost<{ id: string }>(
      db.prepare("SELECT id FROM notes WHERE owner_id = ?1 AND is_default = 1").bind(userId),
      cost,
    );
  const existing = await find();
  if (existing) return existing.id;
  await createDefaultNote(db, userId);
  const created = await find();
  if (!created) throw new Error("default note could not be created");
  return created.id;
}

/**
 * Adds or updates a member by e-mail. Returns false when no user has that e-mail.
 * メールアドレスでメンバーを追加・更新する。該当ユーザーがいなければ false。
 */
export async function upsertMember(
  db: D1Database,
  noteId: string,
  email: string,
  role: "viewer" | "editor",
): Promise<boolean> {
  const result = await db
    .prepare(
      `INSERT INTO note_members (note_id, user_id, role)
       SELECT ?1, id, ?3 FROM user WHERE email = ?2
       ON CONFLICT (note_id, user_id) DO UPDATE SET role = excluded.role`,
    )
    .bind(noteId, email, role)
    .run();
  return result.meta.changes > 0;
}
