import { randomUUID } from "crypto";
import { sqlite } from "./database";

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
  details: string | null;
  created_at: string;
};

export function logAudit(entry: AuditEntryInput): void {
  sqlite
    .prepare(
      `INSERT INTO audit_log (id, actor_id, action, target, details, created_at) VALUES (?, ?, ?, ?, ?, ?)`
    )
    .run(
      randomUUID(),
      entry.actorId,
      entry.action,
      entry.target ?? null,
      entry.details ? JSON.stringify(entry.details) : null,
      new Date().toISOString()
    );
}

export function listAuditLog(limit = 100): AuditEntry[] {
  const rows = sqlite
    .prepare(`SELECT * FROM audit_log ORDER BY created_at DESC LIMIT ?`)
    .all(limit) as AuditRow[];
  return rows.map((row) => ({
    id: row.id,
    actorId: row.actor_id,
    action: row.action,
    target: row.target,
    details: row.details ? JSON.parse(row.details) : null,
    createdAt: row.created_at,
  }));
}
