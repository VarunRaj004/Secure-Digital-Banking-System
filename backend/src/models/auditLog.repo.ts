import { randomUUID } from "crypto";
import { getPool } from "../db/pool";

export type AuditAction =
  | "login_success"
  | "login_failure"
  | "register"
  | "deposit"
  | "withdrawal"
  | "transfer"
  | "role_change";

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

export async function listAuditLog(limit = 100): Promise<AuditEntry[]> {
  const { rows } = await getPool().query<AuditRow>(
    `SELECT * FROM audit_log ORDER BY created_at DESC LIMIT $1`,
    [limit]
  );
  return rows.map(toAuditEntry);
}
