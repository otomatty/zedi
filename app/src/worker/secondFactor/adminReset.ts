/** すべての確認方法を失った人の管理者による復旧用 SQL(docs/secondFactorRecovery.md、scripts/resetSecondFactor.mjs から実行)。Worker 自身は使わない。 */

const ADDRESS = /^[a-z0-9!#$%&'*+/=?^_`{|}~.-]+@[a-z0-9-]+(\.[a-z0-9-]+)+$/;

export function normalizeEmail(email: string): string {
  const normalized = email.trim().toLowerCase();
  if (!ADDRESS.test(normalized))
    throw new Error(`not a plain email address: ${JSON.stringify(email)}`);
  return normalized;
}

/** SQLite は倍にしていない引用符でだけ文字列を終える。 */
const literal = (email: string) => `'${normalizeEmail(email).replaceAll("'", "''")}'`;

export function inspectSql(email: string): string {
  return [
    "SELECT u.id, u.email, u.created_at,",
    "(SELECT COUNT(*) FROM passkeys p WHERE p.user_id = u.id) AS passkeys,",
    "(SELECT COUNT(*) FROM totp_factors t WHERE t.user_id = u.id AND t.confirmed_at IS NOT NULL) AS authenticator_app,",
    "(SELECT COUNT(*) FROM recovery_codes r WHERE r.user_id = u.id AND r.used_at IS NULL) AS recovery_codes_left,",
    "(SELECT COUNT(*) FROM session s WHERE s.user_id = u.id) AS sessions",
    `FROM user u WHERE u.email = ${literal(email)}`,
  ].join(" ");
}

/** アカウント・Google 連携・ノートは残す。1 トランザクションでまとめて実行する。確認方法が残らないので、次の Google サインインで最初の 1 つを登録し直す。 */
export function resetStatements(email: string): string[] {
  const user = `(SELECT id FROM user WHERE email = ${literal(email)})`;
  return [
    `DELETE FROM webauthn_challenges WHERE session_id IN (SELECT id FROM session WHERE user_id = ${user});`,
    `DELETE FROM passkeys WHERE user_id = ${user};`,
    `DELETE FROM totp_factors WHERE user_id = ${user};`,
    `DELETE FROM recovery_codes WHERE user_id = ${user};`,
    `DELETE FROM second_factor_attempts WHERE user_id = ${user};`,
    `DELETE FROM session WHERE user_id = ${user};`,
  ];
}
