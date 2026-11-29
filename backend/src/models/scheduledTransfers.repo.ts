import { randomUUID } from "crypto";
import { getPool } from "../db/pool";
import { logAudit } from "./auditLog.repo";
import { AccountNotFoundError, ClosedAccountError, CurrencyMismatchError, InsufficientFundsError, NotOwnerError, performTransfer } from "./transactions.repo";

export type Recurrence = "once" | "daily" | "weekly" | "monthly";

export interface ScheduledTransfer {
  id: string;
  ownerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  recurrence: Recurrence;
  nextRunAt: string;
  active: boolean;
  lastError: string | null;
  createdAt: string;
}

type Row = {
  id: string;
  owner_id: string;
  from_account_id: string;
  to_account_id: string;
  amount_cents: number;
  recurrence: Recurrence;
  next_run_at: string;
  active: boolean;
  last_error: string | null;
  created_at: string;
};

function toScheduledTransfer(row: Row): ScheduledTransfer {
  return {
    id: row.id,
    ownerId: row.owner_id,
    fromAccountId: row.from_account_id,
    toAccountId: row.to_account_id,
    amountCents: row.amount_cents,
    recurrence: row.recurrence,
    nextRunAt: row.next_run_at,
    active: row.active,
    lastError: row.last_error,
    createdAt: row.created_at,
  };
}

interface CreateInput {
  ownerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
  recurrence: Recurrence;
  nextRunAt: Date;
}

export async function createScheduledTransfer(input: CreateInput): Promise<ScheduledTransfer> {
  const { rows } = await getPool().query<Row>(
    `INSERT INTO scheduled_transfers
       (id, owner_id, from_account_id, to_account_id, amount_cents, recurrence, next_run_at, active, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, true, $8)
     RETURNING *`,
    [
      randomUUID(),
      input.ownerId,
      input.fromAccountId,
      input.toAccountId,
      input.amountCents,
      input.recurrence,
      input.nextRunAt.toISOString(),
      new Date().toISOString(),
    ]
  );
  return toScheduledTransfer(rows[0]);
}

export async function findScheduledTransfersByOwner(ownerId: string): Promise<ScheduledTransfer[]> {
  const { rows } = await getPool().query<Row>(
    `SELECT * FROM scheduled_transfers WHERE owner_id = $1 ORDER BY created_at DESC`,
    [ownerId]
  );
  return rows.map(toScheduledTransfer);
}

export async function findScheduledTransferById(id: string): Promise<ScheduledTransfer | undefined> {
  const { rows } = await getPool().query<Row>(`SELECT * FROM scheduled_transfers WHERE id = $1`, [id]);
  return rows[0] && toScheduledTransfer(rows[0]);
}

export async function cancelScheduledTransfer(id: string): Promise<void> {
  await getPool().query(`UPDATE scheduled_transfers SET active = false WHERE id = $1`, [id]);
}

function advance(date: Date, recurrence: Recurrence): Date {
  const next = new Date(date);
  if (recurrence === "daily") next.setUTCDate(next.getUTCDate() + 1);
  if (recurrence === "weekly") next.setUTCDate(next.getUTCDate() + 7);
  if (recurrence === "monthly") next.setUTCMonth(next.getUTCMonth() + 1);
  return next;
}

// Callable directly (from the poller in index.ts, or synchronously from
// a test) rather than only reachable via a real timer — a test that
// had to wait on an actual setInterval to verify this would be slow
// and flaky by construction.
export async function runDueScheduledTransfers(now = new Date()): Promise<void> {
  const pool = getPool();
  const { rows: due } = await pool.query<Row>(
    `SELECT * FROM scheduled_transfers WHERE active AND next_run_at <= $1`,
    [now.toISOString()]
  );

  for (const row of due.map(toScheduledTransfer)) {
    try {
      await performTransfer({
        callerId: row.ownerId,
        fromAccountId: row.fromAccountId,
        toAccountId: row.toAccountId,
        amountCents: row.amountCents,
      });
      await logAudit({
        actorId: row.ownerId,
        action: "scheduled_transfer_executed",
        target: row.id,
        details: { amountCents: row.amountCents },
      });
      if (row.recurrence === "once") {
        await pool.query(`UPDATE scheduled_transfers SET active = false, last_error = NULL WHERE id = $1`, [row.id]);
      } else {
        await pool.query(`UPDATE scheduled_transfers SET next_run_at = $1, last_error = NULL WHERE id = $2`, [
          advance(new Date(row.nextRunAt), row.recurrence).toISOString(),
          row.id,
        ]);
      }
    } catch (err) {
      const message = describeFailure(err);
      await logAudit({
        actorId: row.ownerId,
        action: "scheduled_transfer_failed",
        target: row.id,
        details: { reason: message },
      });
      // A one-time schedule that fails won't fix itself by retrying at
      // the same instant, so it's deactivated with the reason attached
      // rather than retried forever. A recurring one is left active —
      // insufficient funds today doesn't mean insufficient funds next
      // week — but still gets its failure recorded for the owner to see.
      if (row.recurrence === "once") {
        await pool.query(`UPDATE scheduled_transfers SET active = false, last_error = $1 WHERE id = $2`, [
          message,
          row.id,
        ]);
      } else {
        await pool.query(`UPDATE scheduled_transfers SET last_error = $1 WHERE id = $2`, [message, row.id]);
      }
    }
  }
}

function describeFailure(err: unknown): string {
  if (err instanceof InsufficientFundsError) return "Insufficient funds";
  if (err instanceof AccountNotFoundError) return "Account not found";
  if (err instanceof ClosedAccountError) return "Account is closed";
  if (err instanceof CurrencyMismatchError) return "Currency mismatch";
  if (err instanceof NotOwnerError) return "Not the account owner";
  return "Unknown error";
}
