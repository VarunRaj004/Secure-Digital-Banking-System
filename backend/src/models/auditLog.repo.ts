import { randomUUID } from "crypto";
import { getPool } from "../db/pool";
import { Page } from "./types";

export type AuditAction =
  | "login_success"
  | "login_failure"
  | "register"
  | "deposit"
  | "withdrawal"
  | "transfer"
  | "role_change"
  | "account_closed"
  | "password_reset_requested"
  | "password_reset_completed"
  | "email_verification_requested"
  | "email_verified"
  | "scheduled_transfer_created"
  | "scheduled_transfer_cancelled"
  | "scheduled_transfer_executed"
  | "scheduled_transfer_failed";

interface AuditEntryInput {
  actorId: string | null;
  action: AuditAction;
  target?: string;
  details?: Record<string, unknown>;
}

export interface AuditEntry {
  id: string;
  actorId: string | null;
  action: AuditAction;
  target: string | null;
  details: Record<string, unknown> | null;
  createdAt: string;
}

type AuditRow = {
  id: string;
  actor_id: string | null;
  action: AuditAction;
  target: string | null;
  details: Record<string, unknown> | null; // jsonb comes back already parsed
  created_at: string;
};

function toAuditEntry(row: AuditRow): AuditEntry {
  return {
    id: row.id,
    actorId: row.actor_id,
    action: row.action,
    target: row.target,
    details: row.details,
    createdAt: row.created_at,
  };
}

export async function logAudit(entry: AuditEntryInput): Promise<void> {
  await getPool().query(
    `INSERT INTO audit_log (id, actor_id, action, target, details, created_at) VALUES ($1, $2, $3, $4, $5, $6)`,
    [
      randomUUID(),
      entry.actorId,
      entry.action,
      entry.target ?? null,
      entry.details ? JSON.stringify(entry.details) : null,
      new Date().toISOString(),
    ]
  );
}

// Keyset pagination, not offset/LIMIT — offset pagination skips or
// duplicates rows when new entries are inserted between page fetches,
// which happens constantly on a live audit log. `cursor` is the id of
// the last item from the previous page; ordering by the (created_at,
// id) tuple (not created_at alone) gives a stable total order even
// when two rows share a timestamp.
export async function listAuditLog(limit = 50, cursor?: string): Promise<Page<AuditEntry>> {
  const pool = getPool();
  let rows: AuditRow[];

  if (cursor) {
    const { rows: cursorRows } = await pool.query<{ created_at: string }>(
      `SELECT created_at FROM audit_log WHERE id = $1`,
      [cursor]
    );
    if (!cursorRows[0]) return { items: [], nextCursor: null };
    rows = (
      await pool.query<AuditRow>(
        `SELECT * FROM audit_log WHERE (created_at, id) < ($1, $2)
         ORDER BY created_at DESC, id DESC LIMIT $3`,
        [cursorRows[0].created_at, cursor, limit]
      )
    ).rows;
  } else {
    rows = (
      await pool.query<AuditRow>(`SELECT * FROM audit_log ORDER BY created_at DESC, id DESC LIMIT $1`, [limit])
    ).rows;
  }

  return {
    items: rows.map(toAuditEntry),
    nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
  };
}
