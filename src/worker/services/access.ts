import type { NoteRole, NoteVisibility, PageCard, PageDetail } from "../../shared/types";
import { firstWithCost, type D1Cost } from "./cost";
import { pageCardColumns, toPageCard, type PageCardRow } from "./pages";

function accessSql(userId: "?1" | "u.value") {
  return {
    role: `CASE WHEN n.owner_id = ${userId} THEN 'owner' ELSE COALESCE(m.role, 'viewer') END`,
    join: `LEFT JOIN note_members m ON m.note_id = n.id AND m.user_id = ${userId}`,
    where: `(n.owner_id = ${userId} OR m.user_id IS NOT NULL OR n.visibility IN ('unlisted', 'public'))`,
  };
}

const singleUser = accessSql("?1");
const batchUsers = accessSql("u.value");

/** `pageCount` はトリガーが保つ。 */
export interface NoteAccess {
  noteId: string;
  title: string;
  visibility: NoteVisibility;
  color: number | null;
  role: NoteRole;
  pageCount: number;
}

export type PageAccess = PageCard & Pick<PageDetail, "noteId" | "role">;

export function getNoteAccess(
  db: D1Database,
  userId: string,
  noteId: string,
  cost?: D1Cost,
): Promise<NoteAccess | null> {
  return firstWithCost<NoteAccess>(
    db
      .prepare(
        `SELECT n.id AS noteId, n.title, n.visibility, n.color, n.page_count AS pageCount, ${singleUser.role} AS role
       FROM notes n ${singleUser.join} WHERE n.id = ?2 AND ${singleUser.where}`,
      )
      .bind(userId, noteId),
    cost,
  );
}

export async function getPageAccess(
  db: D1Database,
  userId: string,
  pageId: string,
  cost?: D1Cost,
): Promise<PageAccess | null> {
  const row = await firstWithCost<PageCardRow & Pick<PageDetail, "noteId" | "role">>(
    db
      .prepare(
        `SELECT ${pageCardColumns}, p.note_id AS noteId, ${singleUser.role} AS role
       FROM pages p JOIN notes n ON n.id = p.note_id ${singleUser.join}
       WHERE p.id = ?2 AND ${singleUser.where}`,
      )
      .bind(userId, pageId),
    cost,
  );
  return row ? toPageCard(row) : null;
}

export async function getPageRoles(
  db: D1Database,
  pageId: string,
  userIds: readonly string[],
): Promise<Map<string, NoteRole>> {
  if (userIds.length === 0) return new Map();
  const { results } = await db
    .prepare(
      `SELECT u.value AS userId, ${batchUsers.role} AS role
       FROM pages p JOIN notes n ON n.id = p.note_id
       CROSS JOIN json_each(?1) u ${batchUsers.join}
       WHERE p.id = ?2 AND ${batchUsers.where}`,
    )
    .bind(JSON.stringify(userIds), pageId)
    .all<{ userId: string; role: NoteRole }>();
  return new Map(results.map(({ userId, role }) => [userId, role]));
}

export const canEdit = (role: NoteRole): boolean => role === "owner" || role === "editor";

export function getImageAccess(
  db: D1Database,
  userId: string,
  imageId: string,
): Promise<{ contentType: string } | null> {
  return db
    .prepare(
      `SELECT i.content_type AS contentType
       FROM images i JOIN notes n ON n.id = i.note_id ${singleUser.join}
       WHERE i.id = ?2 AND ${singleUser.where}`,
    )
    .bind(userId, imageId)
    .first<{ contentType: string }>();
}
