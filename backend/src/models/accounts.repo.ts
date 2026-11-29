import { sqlite } from "./database";
import { Account } from "./types";

type AccountRow = { id: string; owner_id: string; balance_cents: number; currency: string };

function toAccount(row: AccountRow): Account {
  return { id: row.id, ownerId: row.owner_id, balanceCents: row.balance_cents, currency: row.currency };
}

export function createAccount(account: Account): void {
  sqlite
    .prepare(
      `INSERT INTO accounts (id, owner_id, balance_cents, currency) VALUES (?, ?, ?, ?)`
    )
    .run(account.id, account.ownerId, account.balanceCents, account.currency);
}

export function findAccountsByOwner(ownerId: string): Account[] {
  const rows = sqlite
    .prepare(`SELECT id, owner_id, balance_cents, currency FROM accounts WHERE owner_id = ?`)
    .all(ownerId) as AccountRow[];
  return rows.map(toAccount);
}

export function findAccountById(id: string): Account | undefined {
  const row = sqlite
    .prepare(`SELECT id, owner_id, balance_cents, currency FROM accounts WHERE id = ?`)
    .get(id) as AccountRow | undefined;
  return row && toAccount(row);
}

export function depositToAccount(id: string, amountCents: number): Account | undefined {
  sqlite.prepare(`UPDATE accounts SET balance_cents = balance_cents + ? WHERE id = ?`).run(amountCents, id);
  return findAccountById(id);
}
