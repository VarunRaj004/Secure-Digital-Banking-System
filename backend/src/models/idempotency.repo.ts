import { createHash } from "crypto";
import { getPool } from "../db/pool";

export function hashPayload(payload: unknown): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

interface StoredResponse {
  status: number;
  body: unknown;
}

export type ClaimResult =
  | { kind: "claimed" } // this call owns the key; proceed and call saveIdempotentResponse after
  | { kind: "conflict" } // same key, different request body — a client bug
  | { kind: "in_progress" } // another request with this exact key+body is still running
  | { kind: "replay"; response: StoredResponse };

// Atomic: the INSERT either succeeds (we're the only one who will ever
// run the real operation for this key) or fails because another
// request already claimed it first. There is no "check, then act" gap
// for a race to land in.
export async function claimIdempotencyKey(key: string, userId: string, requestHash: string): Promise<ClaimResult> {
  const pool = getPool();
  const inserted = await pool.query(
    `INSERT INTO idempotency_keys (key, user_id, request_hash, created_at) VALUES ($1, $2, $3, $4)
     ON CONFLICT (key, user_id) DO NOTHING RETURNING key`,
    [key, userId, requestHash, new Date().toISOString()]
  );
  if (inserted.rows[0]) return { kind: "claimed" };

  const { rows } = await pool.query<{
    request_hash: string;
    response_status: number | null;
    response_body: unknown;
  }>(`SELECT request_hash, response_status, response_body FROM idempotency_keys WHERE key = $1 AND user_id = $2`, [
    key,
    userId,
  ]);
  if (!rows[0] || rows[0].request_hash !== requestHash) return { kind: "conflict" };
  if (rows[0].response_status === null) return { kind: "in_progress" };
  return { kind: "replay", response: { status: rows[0].response_status, body: rows[0].response_body } };
}

// Used when the claimed operation throws unexpectedly rather than
// completing (even with a handled error response) — without this, the
// row stays stuck with a NULL response forever, and every future retry
// with this key gets "in_progress" with no way to ever actually run.
// Safe to delete rather than leave failed: the underlying operation
// runs in its own DB transaction, so a throw means it was rolled back,
// not partially applied.
export async function releaseIdempotencyKey(key: string, userId: string): Promise<void> {
  await getPool().query(`DELETE FROM idempotency_keys WHERE key = $1 AND user_id = $2`, [key, userId]);
}

export async function saveIdempotentResponse(
  key: string,
  userId: string,
  status: number,
  body: unknown
): Promise<void> {
  await getPool().query(
    `UPDATE idempotency_keys SET response_status = $1, response_body = $2 WHERE key = $3 AND user_id = $4`,
    [status, JSON.stringify(body), key, userId]
  );
}
