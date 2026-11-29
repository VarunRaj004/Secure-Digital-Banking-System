import { randomUUID } from "crypto";
import { sqlite } from "./database";
import { Transaction } from "./types";

export class AccountNotFoundError extends Error {}
export class NotOwnerError extends Error {}
export class InsufficientFundsError extends Error {}

type TransactionRow = {
  id: string;
  from_account_id: string;
  to_account_id: string;
  amount_cents: number;
  created_at: string;
};

function toTransaction(row: TransactionRow): Transaction {
  return {
    id: row.id,
    fromAccountId: row.from_account_id,
    toAccountId: row.to_account_id,
    amountCents: row.amount_cents,
    createdAt: row.created_at,
  };
}

interface TransferInput {
  callerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
}

const getAccountForUpdate = sqlite.prepare(
  `SELECT id, owner_id, balance_cents FROM accounts WHERE id = ?`
);
const debit = sqlite.prepare(
  `UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ?`
);
const credit = sqlite.prepare(
  `UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?`
);
const insertTransaction = sqlite.prepare(
  `INSERT INTO transactions (id, from_account_id, to_account_id, amount_cents, created_at) VALUES (?, ?, ?, ?, ?)`
);

// Runs as a single SQLite transaction: either every statement below commits
// together, or (on a thrown error) none of them do. better-sqlite3 executes
// this synchronously, so no other request can interleave mid-transfer either.
const transferImpl = sqlite.transaction((input: TransferInput): Transaction => {
  const from = getAccountForUpdate.get(input.fromAccountId) as
    | { id: string; owner_id: string; balance_cents: number }
    | undefined;
  const to = getAccountForUpdate.get(input.toAccountId) as
    | { id: string; owner_id: string; balance_cents: number }
    | undefined;

  if (!from || !to) throw new AccountNotFoundError();
  if (from.owner_id !== input.callerId) throw new NotOwnerError();
  if (from.balance_cents < input.amountCents) throw new InsufficientFundsError();

  debit.run(input.amountCents, input.fromAccountId);
  credit.run(input.amountCents, input.toAccountId);

  const transaction: Transaction = {
    id: randomUUID(),
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    amountCents: input.amountCents,
    createdAt: new Date().toISOString(),
  };
  insertTransaction.run(
    transaction.id,
    transaction.fromAccountId,
    transaction.toAccountId,
    transaction.amountCents,
    transaction.createdAt
  );

  return transaction;
});

export function performTransfer(input: TransferInput): Transaction {
  return transferImpl(input);
}

export function findTransactionsForAccounts(accountIds: string[]): Transaction[] {
  if (accountIds.length === 0) return [];
  const placeholders = accountIds.map(() => "?").join(",");
  const rows = sqlite
    .prepare(
      `SELECT id, from_account_id, to_account_id, amount_cents, created_at FROM transactions
       WHERE from_account_id IN (${placeholders}) OR to_account_id IN (${placeholders})`
    )
    .all(...accountIds, ...accountIds) as TransactionRow[];
  return rows.map(toTransaction);
}
