import { createHash, randomBytes, randomUUID } from "crypto";
import { getPool } from "../db/pool";

// Only ever one of these two literals, both defined in this file's own
// migration — never attacker-influenced — so interpolating it into SQL
// below is safe. It exists only because email verification and
// password reset need identical table shapes and logic.
type TokenTable = "email_verification_tokens" | "password_reset_tokens";

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

export async function createToken(table: TokenTable, userId: string, ttlMs: number): Promise<string> {
  const raw = randomBytes(32).toString("hex");
  await getPool().query(
    `INSERT INTO ${table} (id, user_id, token_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), userId, hashToken(raw), new Date(Date.now() + ttlMs).toISOString(), new Date().toISOString()]
  );
  return raw;
}

// Marks the token used and returns the user id, or null if it's
// missing, expired, or already used. One UPDATE with the guard baked
// into the WHERE clause, so a concurrent double-submit of the same
// token can't both succeed.
export async function consumeToken(table: TokenTable, rawToken: string): Promise<string | null> {
  const { rows } = await getPool().query<{ user_id: string }>(
    `UPDATE ${table} SET used_at = now()
     WHERE token_hash = $1 AND used_at IS NULL AND expires_at > now()
     RETURNING user_id`,
    [hashToken(rawToken)]
  );
  return rows[0]?.user_id ?? null;
}
