import { createHash, randomBytes, randomUUID } from "crypto";
import { getPool } from "../db/pool";

const REFRESH_TOKEN_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function hashToken(raw: string): string {
  return createHash("sha256").update(raw).digest("hex");
}

async function insertToken(userId: string): Promise<string> {
  const raw = randomBytes(32).toString("hex");
  await getPool().query(
    `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)`,
    [randomUUID(), userId, hashToken(raw), new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString(), new Date().toISOString()]
  );
  return raw;
}

export async function createRefreshToken(userId: string): Promise<string> {
  return insertToken(userId);
}

interface RotateResult {
  userId: string;
  newToken: string;
}

// Revokes the presented token and issues a new one for the same user,
// atomically — so a concurrent replay of the old token (e.g. an
// attacker who stole it, racing the real user) can't both succeed.
export async function rotateRefreshToken(rawToken: string): Promise<RotateResult | null> {
  const pool = getPool();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { rows } = await client.query<{ id: string; user_id: string }>(
      `UPDATE refresh_tokens SET revoked_at = now()
       WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()
       RETURNING id, user_id`,
      [hashToken(rawToken)]
    );
    if (!rows[0]) {
      await client.query("ROLLBACK");
      return null;
    }
    const newToken = randomBytes(32).toString("hex");
    await client.query(
      `INSERT INTO refresh_tokens (id, user_id, token_hash, expires_at, created_at) VALUES ($1, $2, $3, $4, $5)`,
      [
        randomUUID(),
        rows[0].user_id,
        hashToken(newToken),
        new Date(Date.now() + REFRESH_TOKEN_TTL_MS).toISOString(),
        new Date().toISOString(),
      ]
    );
    await client.query("COMMIT");
    return { userId: rows[0].user_id, newToken };
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

export async function revokeRefreshToken(rawToken: string): Promise<void> {
  await getPool().query(`UPDATE refresh_tokens SET revoked_at = now() WHERE token_hash = $1`, [hashToken(rawToken)]);
}

// Used after a password reset: whoever reset the password should be
// the only one left with a live session, so every existing refresh
// token — including on other devices — is revoked rather than just the
// one presented on the device doing the reset.
export async function revokeAllRefreshTokensForUser(userId: string): Promise<void> {
  await getPool().query(`UPDATE refresh_tokens SET revoked_at = now() WHERE user_id = $1 AND revoked_at IS NULL`, [
    userId,
  ]);
}
