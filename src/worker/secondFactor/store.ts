/** 確認と更新を 1 文で行い、同じコードや登録を同時に取り合っても片方しか通らない。 */

export const MAX_ATTEMPTS = 5;
export const ATTEMPT_WINDOW_MS = 15 * 60_000;

export interface TotpFactor {
  sealedSecret: string;
  confirmed: boolean;
}

export async function findTotp(db: D1Database, userId: string): Promise<TotpFactor | null> {
  const row = await db
    .prepare("SELECT secret, confirmed_at FROM totp_factors WHERE user_id = ?1")
    .bind(userId)
    .first<{ secret: string; confirmed_at: number | null }>();
  return row ? { sealedSecret: row.secret, confirmed: row.confirmed_at !== null } : null;
}

export async function countRecoveryCodes(db: D1Database, userId: string): Promise<number> {
  const row = await db
    .prepare("SELECT COUNT(*) AS n FROM recovery_codes WHERE user_id = ?1 AND used_at IS NULL")
    .bind(userId)
    .first<{ n: number }>();
  return row?.n ?? 0;
}

const ENROLLED = `(EXISTS (SELECT 1 FROM totp_factors WHERE user_id = ?1 AND confirmed_at IS NOT NULL)
  OR EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1))`;
/** 最初の登録だけが書ける更新の条件に使う。 */
const NOT_ENROLLED = `NOT ${ENROLLED}`;

export async function hasFactor(db: D1Database, userId: string): Promise<boolean> {
  const row = await db
    .prepare(`SELECT ${ENROLLED} AS enrolled`)
    .bind(userId)
    .first<{ enrolled: number }>();
  return row?.enrolled === 1;
}

/** 他のセッションの未確定の batch には触れない。確定時は自分の batch だけを残す(`confirmTotp`、`savePasskey`)。 */
function issueCodeStatements(
  db: D1Database,
  userId: string,
  codeHashes: string[],
  batch: string,
  now: number,
) {
  return codeHashes.map((hash) =>
    db
      .prepare(
        `INSERT INTO recovery_codes (user_id, code_hash, created_at, batch)
         SELECT ?1, ?2, ?3, ?4 WHERE ${NOT_ENROLLED}`,
      )
      .bind(userId, hash, now, batch),
  );
}

/** 最初のパスキー登録で渡す復旧用コード。登録を確定するまで使えない。確認方法がすでにあれば何もしない。 */
export async function issueRecoveryCodes(
  db: D1Database,
  userId: string,
  codeHashes: string[],
  batch: string,
  now: number,
): Promise<void> {
  await db.batch(issueCodeStatements(db, userId, codeHashes, batch, now));
}

/** 復旧用コードは秘密鍵と同時に渡す(確認の応答が失われても何も失わない)。この登録を確定するまで使えない。確定済みのアプリがあれば何も変えず false。 */
export async function savePendingEnrollment(
  db: D1Database,
  userId: string,
  sealedSecret: string,
  codeHashes: string[],
  batch: string | null,
  now: number,
): Promise<boolean> {
  const [saved] = await db.batch([
    db
      .prepare(
        `INSERT INTO totp_factors (user_id, secret, created_at, recovery_batch) VALUES (?1, ?2, ?3, ?4)
         ON CONFLICT (user_id) DO UPDATE SET secret = excluded.secret,
           created_at = excluded.created_at, recovery_batch = excluded.recovery_batch
         WHERE totp_factors.confirmed_at IS NULL`,
      )
      .bind(userId, sealedSecret, now, batch),
    ...(batch ? issueCodeStatements(db, userId, codeHashes, batch, now) : []),
  ]);
  return (saved?.meta.changes ?? 0) > 0;
}

/** その間に確定・差し替えされていれば失敗する。最初の確認方法としては、その間にパスキーが登録されても失敗し(同じ文で確かめる)、この登録の復旧用コードだけを残す。 */
export async function confirmTotp(
  db: D1Database,
  userId: string,
  sealedSecret: string,
  step: number,
  now: number,
  firstFactor: boolean,
): Promise<boolean> {
  const confirm = db
    .prepare(
      `UPDATE totp_factors SET confirmed_at = ?4, last_used_step = ?3
       WHERE user_id = ?1 AND secret = ?2 AND confirmed_at IS NULL
         ${firstFactor ? "AND NOT EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1)" : ""}`,
    )
    .bind(userId, sealedSecret, step, now);
  if (!firstFactor) return (await confirm.run()).meta.changes > 0;
  const [confirmed] = await db.batch([
    confirm,
    db
      .prepare(
        `DELETE FROM recovery_codes WHERE user_id = ?1
           AND batch IS NOT (SELECT recovery_batch FROM totp_factors WHERE user_id = ?1)
           AND EXISTS (SELECT 1 FROM totp_factors
                       WHERE user_id = ?1 AND secret = ?2 AND confirmed_at = ?3)`,
      )
      .bind(userId, sealedSecret, now),
  ]);
  return (confirmed?.meta.changes ?? 0) > 0;
}

export async function useTotpStep(db: D1Database, userId: string, step: number): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE totp_factors SET last_used_step = ?2
       WHERE user_id = ?1 AND confirmed_at IS NOT NULL AND (last_used_step IS NULL OR last_used_step < ?2)`,
    )
    .bind(userId, step)
    .run();
  return result.meta.changes > 0;
}

/** 存在しない・使用済み・未完了の登録(確認済みのアプリもパスキーもない)の分なら false。 */
export async function useRecoveryCode(
  db: D1Database,
  userId: string,
  hash: string,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE recovery_codes SET used_at = ?3
       WHERE user_id = ?1 AND code_hash = ?2 AND used_at IS NULL AND ${ENROLLED}`,
    )
    .bind(userId, hash, now)
    .run();
  return result.meta.changes > 0;
}

/** コードを確かめる前に数える(同時のリクエストでも上限を超えない)。上限なら待つ時間を返す。 */
export async function reserveAttempt(
  db: D1Database,
  userId: string,
  now: number,
): Promise<{ allowed: true } | { allowed: false; retryAfterMs: number }> {
  const row = await db
    .prepare(
      `INSERT INTO second_factor_attempts (user_id, attempts, window_started_at) VALUES (?1, 1, ?2)
       ON CONFLICT (user_id) DO UPDATE SET
         attempts = CASE WHEN window_started_at <= ?2 - ?3 THEN 1 ELSE attempts + 1 END,
         window_started_at = CASE WHEN window_started_at <= ?2 - ?3 THEN ?2 ELSE window_started_at END
       RETURNING attempts, window_started_at`,
    )
    .bind(userId, now, ATTEMPT_WINDOW_MS)
    .first<{ attempts: number; window_started_at: number }>();
  if (!row || row.attempts <= MAX_ATTEMPTS) return { allowed: true };
  return { allowed: false, retryAfterMs: row.window_started_at + ATTEMPT_WINDOW_MS - now };
}

export async function clearAttempts(db: D1Database, userId: string): Promise<void> {
  await db.prepare("DELETE FROM second_factor_attempts WHERE user_id = ?1").bind(userId).run();
}

/** ミリ秒。Cookie キャッシュではなく D1 から読む。 */
export async function secondFactorAt(db: D1Database, sessionId: string): Promise<number | null> {
  const row = await db
    .prepare("SELECT second_factor_at FROM session WHERE id = ?1")
    .bind(sessionId)
    .first<{ second_factor_at: number | null }>();
  return row?.second_factor_at ?? null;
}

export interface StoredPasskey {
  id: string;
  publicKey: string;
  counter: number;
  transports: string[];
}

export async function listPasskeys(db: D1Database, userId: string): Promise<StoredPasskey[]> {
  const { results } = await db
    .prepare("SELECT id, public_key, counter, transports FROM passkeys WHERE user_id = ?1")
    .bind(userId)
    .all<{ id: string; public_key: string; counter: number; transports: string | null }>();
  return results.map((row) => ({
    id: row.id,
    publicKey: row.public_key,
    counter: row.counter,
    transports: row.transports ? (JSON.parse(row.transports) as string[]) : [],
  }));
}

/** 最初の確認方法としては、まだ確認方法がないことを同じ文で確かめる(別セッションの確定と競っても Google だけでは足せない)。この登録(`batch`)の復旧用コードだけを残す。 */
export async function savePasskey(
  db: D1Database,
  userId: string,
  passkey: StoredPasskey & { name: string },
  now: number,
  firstFactor: { batch: string | null } | null,
): Promise<boolean> {
  const insert = db
    .prepare(
      `INSERT INTO passkeys (id, user_id, public_key, counter, transports, name, created_at)
       SELECT ?2, ?1, ?3, ?4, ?5, ?6, ?7 WHERE ${firstFactor ? NOT_ENROLLED : "1"}
       ON CONFLICT (id) DO NOTHING`,
    )
    .bind(
      userId,
      passkey.id,
      passkey.publicKey,
      passkey.counter,
      JSON.stringify(passkey.transports),
      passkey.name,
      now,
    );
  if (!firstFactor) return (await insert.run()).meta.changes > 0;
  const [inserted] = await db.batch([
    insert,
    db
      .prepare(
        `DELETE FROM recovery_codes WHERE user_id = ?1 AND batch IS NOT ?2
           AND EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1 AND id = ?3 AND created_at = ?4)`,
      )
      .bind(userId, firstFactor.batch, passkey.id, now),
  ]);
  return (inserted?.meta.changes ?? 0) > 0;
}

export interface PasskeySummary {
  id: string;
  name: string;
  createdAt: number;
  lastUsedAt: number | null;
}

export async function describePasskeys(db: D1Database, userId: string): Promise<PasskeySummary[]> {
  const { results } = await db
    .prepare(
      `SELECT id, name, created_at, last_used_at FROM passkeys WHERE user_id = ?1
       ORDER BY created_at, id`,
    )
    .bind(userId)
    .all<{ id: string; name: string; created_at: number; last_used_at: number | null }>();
  return results.map((row) => ({
    id: row.id,
    name: row.name,
    createdAt: row.created_at,
    lastUsedAt: row.last_used_at,
  }));
}

/** ほかの確認方法が残るときだけ消す。条件は同じ文の中で確かめるので、同時の削除で 0 件にならない。消せたときだけ、同じ batch で今のセッション以外を終える(`changes()` は直前の削除の件数)。 */
export async function deletePasskey(
  db: D1Database,
  userId: string,
  id: string,
  keepSessionId: string,
): Promise<boolean> {
  const [result] = await db.batch([
    db
      .prepare(
        `DELETE FROM passkeys WHERE user_id = ?1 AND id = ?2
           AND (EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1 AND id <> ?2)
                OR EXISTS (SELECT 1 FROM totp_factors WHERE user_id = ?1 AND confirmed_at IS NOT NULL))`,
      )
      .bind(userId, id),
    db
      .prepare("DELETE FROM session WHERE user_id = ?1 AND id <> ?2 AND changes() > 0")
      .bind(userId, keepSessionId),
  ]);
  return (result?.meta.changes ?? 0) > 0;
}

/** パスキーが残るときだけ消す(同じ文で確かめる)。消せたときだけ、同じ batch で今のセッション以外を終える。 */
export async function deleteTotp(
  db: D1Database,
  userId: string,
  keepSessionId: string,
): Promise<boolean> {
  const [result] = await db.batch([
    db
      .prepare(
        `DELETE FROM totp_factors WHERE user_id = ?1 AND confirmed_at IS NOT NULL
           AND EXISTS (SELECT 1 FROM passkeys WHERE user_id = ?1)`,
      )
      .bind(userId),
    db
      .prepare("DELETE FROM session WHERE user_id = ?1 AND id <> ?2 AND changes() > 0")
      .bind(userId, keepSessionId),
  ]);
  return (result?.meta.changes ?? 0) > 0;
}

/** 1 トランザクションで、別の batch のコードを(使用済みかを問わず)消して新しいものを足す。同じ batch での再実行は何も変えないので、再送された確認で使用済みのコードが復活しない。 */
export async function replaceRecoveryCodes(
  db: D1Database,
  userId: string,
  codeHashes: string[],
  batch: string,
  now: number,
): Promise<void> {
  await db.batch([
    db
      .prepare("DELETE FROM recovery_codes WHERE user_id = ?1 AND batch IS NOT ?2")
      .bind(userId, batch),
    ...codeHashes.map((hash) =>
      db
        .prepare(
          `INSERT OR IGNORE INTO recovery_codes (user_id, code_hash, created_at, batch)
           VALUES (?1, ?2, ?3, ?4)`,
        )
        .bind(userId, hash, now, batch),
    ),
  ]);
}

/** 確かめたときのカウンターのままのときだけ更新する(同時の確認が両方通らないようにする)。 */
export async function usePasskey(
  db: D1Database,
  userId: string,
  id: string,
  checkedCounter: number,
  newCounter: number,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare(
      `UPDATE passkeys SET counter = ?4, last_used_at = ?5
       WHERE id = ?2 AND user_id = ?1 AND counter = ?3`,
    )
    .bind(userId, id, checkedCounter, newCounter, now)
    .run();
  return result.meta.changes > 0;
}

export const CHALLENGE_TTL_MS = 5 * 60_000;

/** 以前のものは置き換える。最初のパスキーを登録するときは復旧用コードの batch も保存する。 */
export async function saveChallenge(
  db: D1Database,
  sessionId: string,
  purpose: "register" | "authenticate",
  challenge: string,
  now: number,
  recoveryBatch: string | null = null,
): Promise<void> {
  await db
    .prepare(
      `INSERT INTO webauthn_challenges (session_id, purpose, challenge, recovery_batch, expires_at)
       VALUES (?1, ?2, ?3, ?4, ?5)
       ON CONFLICT (session_id, purpose) DO UPDATE SET challenge = excluded.challenge,
         recovery_batch = excluded.recovery_batch, expires_at = excluded.expires_at`,
    )
    .bind(sessionId, purpose, challenge, recoveryBatch, now + CHALLENGE_TTL_MS)
    .run();
}

/** 取り出すと同時に削除する。 */
export async function takeChallenge(
  db: D1Database,
  sessionId: string,
  purpose: "register" | "authenticate",
  now: number,
): Promise<{ challenge: string; recoveryBatch: string | null } | null> {
  const row = await db
    .prepare(
      `DELETE FROM webauthn_challenges WHERE session_id = ?1 AND purpose = ?2
       RETURNING challenge, recovery_batch, expires_at`,
    )
    .bind(sessionId, purpose)
    .first<{ challenge: string; recovery_batch: string | null; expires_at: number }>();
  return row && row.expires_at > now
    ? { challenge: row.challenge, recoveryBatch: row.recovery_batch }
    : null;
}

export async function markSessionVerified(
  db: D1Database,
  sessionId: string,
  now: number,
): Promise<boolean> {
  const result = await db
    .prepare("UPDATE session SET second_factor_at = ?2, updated_at = ?2 WHERE id = ?1")
    .bind(sessionId, now)
    .run();
  return result.meta.changes > 0;
}

export async function deleteSession(db: D1Database, sessionId: string): Promise<void> {
  await db.prepare("DELETE FROM session WHERE id = ?1").bind(sessionId).run();
}

/** 今のセッションだけを残す。 */
export async function endOtherSessions(
  db: D1Database,
  userId: string,
  keepSessionId: string,
): Promise<void> {
  await db
    .prepare("DELETE FROM session WHERE user_id = ?1 AND id <> ?2")
    .bind(userId, keepSessionId)
    .run();
}

/** 持ち主が合い、期限内のセッション ID だけを返す。 */
export async function liveSessionIds(
  db: D1Database,
  pairs: readonly { sessionId: string; userId: string }[],
  now: number,
): Promise<Set<string>> {
  if (pairs.length === 0) return new Set();
  const { results } = await db
    .prepare(
      `SELECT s.id FROM session s CROSS JOIN json_each(?1) p
       WHERE s.id = p.value ->> 0 AND s.user_id = p.value ->> 1 AND s.expires_at > ?2`,
    )
    .bind(JSON.stringify(pairs.map((p) => [p.sessionId, p.userId])), now)
    .all<{ id: string }>();
  return new Set(results.map((row) => row.id));
}
