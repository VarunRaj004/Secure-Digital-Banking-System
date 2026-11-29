import { randomUUID } from "crypto";
import { sqlite } from "./database";
import { Transaction, TransactionType } from "./types";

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

const getAccount = sqlite.prepare(
  `SELECT id, owner_id, balance_cents FROM accounts WHERE id = ?`
);
const debit = sqlite.prepare(
  `UPDATE accounts SET balance_cents = balance_cents - ? WHERE id = ?`
);
const credit = sqlite.prepare(
  `UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?`
);
const insertTransaction = sqlite.prepare(
  `INSERT INTO transactions (id, type, from_account_id, to_account_id, amount_cents, actor_id, created_at)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);

function insert(
  type: TransactionType,
  fromAccountId: string | null,
  toAccountId: string | null,
  amountCents: number,
  actorId: string
): Transaction {
  const transaction: Transaction = {
    id: randomUUID(),
    type,
    fromAccountId,
    toAccountId,
    amountCents,
    actorId,
    createdAt: new Date().toISOString(),
  };
  insertTransaction.run(
    transaction.id,
    transaction.type,
    transaction.fromAccountId,
    transaction.toAccountId,
    transaction.amountCents,
    transaction.actorId,
    transaction.createdAt
  );
  return transaction;
}

interface TransferInput {
  callerId: string;
  fromAccountId: string;
  toAccountId: string;
  amountCents: number;
}

// Each of these runs as a single SQLite transaction: either every
// statement commits together, or (on a thrown error) none do. better-
// sqlite3 executes the callback synchronously, so no other request can
// interleave mid-operation either — that's what rules out the double-
// spend race a naive read-then-write would allow.
const transferImpl = sqlite.transaction((input: TransferInput): Transaction => {
  const from = getAccount.get(input.fromAccountId) as
    | { id: string; owner_id: string; balance_cents: number }
    | undefined;
  const to = getAccount.get(input.toAccountId) as
    | { id: string; owner_id: string; balance_cents: number }
    | undefined;

  if (!from || !to) throw new AccountNotFoundError();
  if (from.owner_id !== input.callerId) throw new NotOwnerError();
  if (from.balance_cents < input.amountCents) throw new InsufficientFundsError();

  debit.run(input.amountCents, input.fromAccountId);
  credit.run(input.amountCents, input.toAccountId);

  return insert("transfer", input.fromAccountId, input.toAccountId, input.amountCents, input.callerId);
});

export function performTransfer(input: TransferInput): Transaction {
  return transferImpl(input);
}

interface WithdrawInput {
  callerId: string;
  accountId: string;
  amountCents: number;
}

const withdrawImpl = sqlite.transaction((input: WithdrawInput): Transaction => {
  const account = getAccount.get(input.accountId) as
    | { id: string; owner_id: string; balance_cents: number }
    | undefined;

  if (!account) throw new AccountNotFoundError();
  if (account.owner_id !== input.callerId) throw new NotOwnerError();
  if (account.balance_cents < input.amountCents) throw new InsufficientFundsError();

  debit.run(input.amountCents, input.accountId);

  return insert("withdrawal", input.accountId, null, input.amountCents, input.callerId);
});

export function performWithdrawal(input: WithdrawInput): Transaction {
  return withdrawImpl(input);
}

const depositImpl = sqlite.transaction(
  (accountId: string, amountCents: number, actorId: string): Transaction => {
    credit.run(amountCents, accountId);
    return insert("deposit", null, accountId, amountCents, actorId);
  }
);

export function recordDeposit(accountId: string, amountCents: number, actorId: string): Transaction {
  return depositImpl(accountId, amountCents, actorId);
}

export function findTransactionsForAccounts(accountIds: string[]): Transaction[] {
  if (accountIds.length === 0) return [];
  const placeholders = accountIds.map(() => "?").join(",");
  const rows = sqlite
    .prepare(
      `SELECT * FROM transactions
       WHERE from_account_id IN (${placeholders}) OR to_account_id IN (${placeholders})
       ORDER BY created_at DESC`
    )
    .all(...accountIds, ...accountIds) as TransactionRow[];
  return rows.map(toTransaction);
}
