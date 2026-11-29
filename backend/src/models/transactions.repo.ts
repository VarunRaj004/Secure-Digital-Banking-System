import { randomUUID } from "crypto";
import { PoolClient } from "pg";
import { withTransaction } from "../db/transaction";
import { getPool } from "../db/pool";
import { Page, Transaction, TransactionType } from "./types";

export class AccountNotFoundError extends Error {}
export class NotOwnerError extends Error {}
export class InsufficientFundsError extends Error {}

type TransactionRow = {
  id: string;
  type: TransactionType;
  from_account_id: string | null;
  to_account_id: string | null;
  amount_cents: number;
  actor_id: string;
  created_at: string;
};

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    type: row.type,
    fromAccountId: row.from_account_id,
    toAccountId: row.to_account_id,
    amountCents: row.amount_cents,
    actorId: row.actor_id,
    createdAt: row.created_at,
  };
}

type AccountForUpdate = { id: string; owner_id: string; balance_cents: number };

async function lockAccount(client: PoolClient, accountId: string): Promise<AccountForUpdate | undefined> {
  const { rows } = await client.query<AccountForUpdate>(
    `SELECT id, owner_id, balance_cents FROM accounts WHERE id = $1 FOR UPDATE`,
    [accountId]
  );
  return rows[0];
}

async function insert(
  client: PoolClient,
  type: TransactionType,
  fromAccountId: string | null,
  toAccountId: string | null,
  amountCents: number,
  actorId: string
): Promise<Transaction> {
  const transaction: Transaction = {
    id: randomUUID(),
    type,
    fromAccountId,
    toAccountId,
    amountCents,
    actorId,
    createdAt: new Date().toISOString(),
  };
  await client.query(
    `INSERT INTO transactions (id, type, from_account_id, to_account_id, amount_cents, actor_id, created_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [
      transaction.id,
      transaction.type,
      transaction.fromAccountId,
      transaction.toAccountId,
      transaction.amountCents,
      transaction.actorId,
      transaction.createdAt,
    ]
  );
  return transaction;
}

interface TransferInput {
  callerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
}

export async function performTransfer(input: TransferInput): Promise<Transaction> {
  return withTransaction(async (client) => {
    // Lock both rows for the duration of this transaction so a
    // concurrent transfer touching either account has to wait rather
    // than read a stale balance (the double-spend race a naive
    // read-then-write allows). Locking in a fixed order (by id) rather
    // than "from, then to" prevents a deadlock between two transfers
    // moving money in opposite directions between the same two
    // accounts at the same time.
    const sameAccount = input.fromAccountId === input.toAccountId;
    const [firstId, secondId] = [input.fromAccountId, input.toAccountId].sort();
    const locked = new Map<string, AccountForUpdate>();
    const first = await lockAccount(client, firstId);
    if (first) locked.set(first.id, first);
    if (!sameAccount) {
      const second = await lockAccount(client, secondId);
      if (second) locked.set(second.id, second);
    }

    const from = locked.get(input.fromAccountId);
    const to = locked.get(input.toAccountId);

    if (!from || !to) throw new AccountNotFoundError();
    if (from.owner_id !== input.callerId) throw new NotOwnerError();
    if (from.balance_cents < input.amountCents) throw new InsufficientFundsError();

    await client.query(`UPDATE accounts SET balance_cents = balance_cents - $1 WHERE id = $2`, [
      input.amountCents,
      input.fromAccountId,
    ]);
    await client.query(`UPDATE accounts SET balance_cents = balance_cents + $1 WHERE id = $2`, [
      input.amountCents,
      input.toAccountId,
    ]);

    return insert(client, "transfer", input.fromAccountId, input.toAccountId, input.amountCents, input.callerId);
  });
}

interface WithdrawInput {
  callerId: string;
  accountId: string;
  amountCents: number;
}

export async function performWithdrawal(input: WithdrawInput): Promise<Transaction> {
  return withTransaction(async (client) => {
    const account = await lockAccount(client, input.accountId);

    if (!account) throw new AccountNotFoundError();
    if (account.owner_id !== input.callerId) throw new NotOwnerError();
    if (account.balance_cents < input.amountCents) throw new InsufficientFundsError();

    await client.query(`UPDATE accounts SET balance_cents = balance_cents - $1 WHERE id = $2`, [
      input.amountCents,
      input.accountId,
    ]);

    return insert(client, "withdrawal", input.accountId, null, input.amountCents, input.callerId);
  });
}

export async function recordDeposit(accountId: string, amountCents: number, actorId: string): Promise<Transaction> {
  return withTransaction(async (client) => {
    await client.query(`UPDATE accounts SET balance_cents = balance_cents + $1 WHERE id = $2`, [
      amountCents,
      accountId,
    ]);
    return insert(client, "deposit", null, accountId, amountCents, actorId);
  });
}

// Keyset pagination for the same reason as the audit log (see
// listAuditLog): offset pagination skips/duplicates rows as new
// transactions land between page fetches.
export async function findTransactionsForAccounts(
  accountIds: string[],
  limit = 50,
  cursor?: string
): Promise<Page<Transaction>> {
  if (accountIds.length === 0) return { items: [], nextCursor: null };
  const pool = getPool();
  let rows: TransactionRow[];

  if (cursor) {
    const { rows: cursorRows } = await pool.query<{ created_at: string }>(
      `SELECT created_at FROM transactions WHERE id = $1`,
      [cursor]
    );
    if (!cursorRows[0]) return { items: [], nextCursor: null };
    rows = (
      await pool.query<TransactionRow>(
        `SELECT * FROM transactions
         WHERE (from_account_id = ANY($1) OR to_account_id = ANY($1))
           AND (created_at, id) < ($2, $3)
         ORDER BY created_at DESC, id DESC LIMIT $4`,
        [accountIds, cursorRows[0].created_at, cursor, limit]
      )
    ).rows;
  } else {
    rows = (
      await pool.query<TransactionRow>(
        `SELECT * FROM transactions
         WHERE from_account_id = ANY($1) OR to_account_id = ANY($1)
         ORDER BY created_at DESC, id DESC LIMIT $2`,
        [accountIds, limit]
      )
    ).rows;
  }

  return {
    items: rows.map(toTransaction),
    nextCursor: rows.length === limit ? rows[rows.length - 1].id : null,
  };
}
