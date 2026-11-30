import type { Connection, ConnectionContext } from "partyserver";
import { YServer } from "y-partyserver";
import * as Y from "yjs";
import { ROLE_HEADER, USER_HEADER } from "./realtime/authorize";
import { extractPageIndex } from "./realtime/pageIndex";
import { extractPlainText, toPreview } from "./realtime/plainText";
import { REAUTHORIZE_INTERVAL_MS, planReauthorization } from "./realtime/reauthorize";
import { getPageRoles } from "./services/access";

type ConnectionState = { readOnly: boolean; userId: string | null };

/**
 * One Durable Object per page: holds the Y.js document, syncs editors over hibernatable
 * WebSockets, persists to its own SQLite and projects text and page metadata back to D1.
 * ページごとの Durable Object。Y.js 文書を同期・保存し、本文とページの索引を D1 へ書き戻す。
 */
export class PageRoom extends YServer {
  static options = { hibernate: true };
  static callbackOptions = { debounceWait: 2_000, debounceMaxWait: 10_000 };
  private saving: Promise<void> = Promise.resolve();

  /**
   * Remembers the verified user and their write permission, then starts checking access.
   * 認証済みユーザーと書き込み権限を保持し、アクセス権の再確認を始める。
   */
  async onConnect(connection: Connection<ConnectionState>, ctx: ConnectionContext): Promise<void> {
    connection.setState({
      readOnly: ctx.request.headers.get(ROLE_HEADER) === "viewer",
      userId: ctx.request.headers.get(USER_HEADER),
    });
    await this.scheduleReauthorization();
    await super.onConnect(connection, ctx);
  }

  /**
   * Rechecks open connections and schedules another check while the room is in use.
   * 接続中のアクセス権を再確認し、接続が残っていれば次の確認を予約する。
   */
  async onAlarm(): Promise<void> {
    const connections = [...this.getConnections<ConnectionState>()];
    if (connections.length === 0) return;

    // PartyServer's connection IDs can be client-supplied. Index this snapshot by socket.
    const snapshot = connections.map((connection, index) => ({
      id: String(index),
      userId: connection.state?.userId ?? null,
      readOnly: this.isReadOnly(connection),
    }));
    const userIds = new Set<string>();
    for (const { userId } of snapshot) {
      if (userId !== null) userIds.add(userId);
    }

    // Retry on the next alarm if D1 is temporarily unavailable, keeping connections intact.
    const roles = await getPageRoles(this.env.DB, this.name, [...userIds]).catch(() => null);
    if (roles) {
      const plan = planReauthorization(snapshot, roles);
      for (const id of plan.close) {
        const connection = connections[Number(id)];
        if (connection?.readyState === WebSocket.OPEN) connection.close(4403, "access revoked");
      }
      for (const { id, readOnly } of plan.setReadOnly) {
        const connection = connections[Number(id)];
        if (connection?.readyState === WebSocket.OPEN && connection.state) {
          connection.setState({ ...connection.state, readOnly });
        }
      }
    }
    if (!this.getConnections()[Symbol.iterator]().next().done) {
      await this.scheduleReauthorization();
    }
  }

  /**
   * Also called when the room wakes for connections established before reauthorization existed.
   * 再認可の導入前から残っている接続のため、部屋が起きたときにも呼ぶ。
   */
  async resumeReauthorization(): Promise<void> {
    let hasCurrentConnection = false;
    for (const connection of this.getConnections<ConnectionState>()) {
      if (typeof connection.state?.userId === "string") {
        hasCurrentConnection = true;
      } else {
        connection.close(4403, "access revoked");
      }
    }
    if (hasCurrentConnection) await this.scheduleReauthorization();
  }

  private async scheduleReauthorization(): Promise<void> {
    const storage = this.ctx.storage;
    if ((await storage.getAlarm()) === null) {
      await storage.setAlarm(Date.now() + REAUTHORIZE_INTERVAL_MS);
    }
  }

  /**
   * Rejects writes without a verified user ID so legacy sockets cannot edit before reauthorization.
   * 旧接続が権限の再確認前に編集できないよう、確認済みのユーザー ID がない接続は読み取り専用にする。
   */
  isReadOnly(connection: Connection<ConnectionState>): boolean {
    const state = connection.state;
    return typeof state?.userId !== "string" || (state.readOnly ?? true);
  }

  /** Restores the persisted document when the object starts (also after hibernation). */
  async onLoad(): Promise<void> {
    this.ctx.storage.sql.exec(
      "CREATE TABLE IF NOT EXISTS ydoc (id INTEGER PRIMARY KEY, state BLOB NOT NULL)",
    );
    const row = this.ctx.storage.sql
      .exec<{ state: ArrayBuffer }>("SELECT state FROM ydoc WHERE id = 1")
      .toArray()[0];
    if (row) Y.applyUpdate(this.document, new Uint8Array(row.state));
    await this.resumeReauthorization();
  }

  /**
   * Persists the merged state and updates the page's D1 projections (debounced).
   * 統合済みの文書を保存し、D1 の検索とページ用の索引を更新する（デバウンスあり）。
   */
  async onSave(): Promise<void> {
    this.ctx.storage.sql.exec(
      "INSERT OR REPLACE INTO ydoc (id, state) VALUES (1, ?)",
      Y.encodeStateAsUpdate(this.document),
    );
    const text = extractPlainText(this.document);
    const index = extractPageIndex(this.document);
    const links = JSON.stringify(index.links.slice(0, 500).map(({ key, title }) => [key, title]));
    const tags = JSON.stringify(index.tags.slice(0, 200).map(({ key, tag }) => [key, tag]));
    // Save D1 snapshots in order even when a debounce callback overlaps the prior write.
    // デバウンス処理が重なっても、D1 への書き戻し順を保つ。
    this.saving = this.saving
      .catch(() => {})
      .then(() => this.saveProjection(text, index.thumbnailUrl, links, tags));
    await this.saving;
  }

  private async saveProjection(
    text: string,
    thumbnailUrl: string | null,
    links: string,
    tags: string,
  ): Promise<void> {
    const db = this.env.DB;
    const pageId = this.name;
    // Formatting and image edits can change the index without changing the plain text.
    // マークや画像だけを編集すると、本文のテキストは変わらず索引が変わる。
    const result = await db
      .prepare(
        `UPDATE pages SET content_text = ?1, preview = ?2, updated_at = ?3 WHERE id = ?4 AND (
           content_text <> ?1 OR thumbnail_url IS NOT ?5 OR
           (SELECT json_group_array(json_array(target_key, target_title))
            FROM (SELECT target_key, target_title FROM page_links WHERE source_page_id = ?4 ORDER BY rowid)) <> ?6 OR
           (SELECT json_group_array(json_array(tag_key, tag))
            FROM (SELECT tag_key, tag FROM page_tags WHERE page_id = ?4 ORDER BY rowid)) <> ?7
         )`,
      )
      .bind(text, toPreview(text), Date.now(), pageId, thumbnailUrl, links, tags)
      .run();
    if (result.meta.changes === 0) return;

    // Insert links in document order so connections can recover it via rowid.
    // 文書順にリンクを登録し、つながりの表示では rowid で文書順を復元する。
    await db.batch([
      db.prepare("UPDATE pages SET thumbnail_url = ? WHERE id = ?").bind(thumbnailUrl, pageId),
      db.prepare("DELETE FROM page_links WHERE source_page_id = ?").bind(pageId),
      db
        .prepare(
          `INSERT INTO page_links (source_page_id, note_id, target_key, target_title)
           SELECT p.id, p.note_id, j.value ->> 0, j.value ->> 1
           FROM pages p CROSS JOIN json_each(?1) j WHERE p.id = ?2 ORDER BY j.key`,
        )
        .bind(links, pageId),
      db.prepare("DELETE FROM page_tags WHERE page_id = ?").bind(pageId),
      db
        .prepare(
          `INSERT INTO page_tags (page_id, note_id, tag_key, tag)
           SELECT p.id, p.note_id, j.value ->> 0, j.value ->> 1
           FROM pages p CROSS JOIN json_each(?1) j WHERE p.id = ?2 ORDER BY j.key`,
        )
        .bind(tags, pageId),
    ]);
  }
}
