import { getPool } from "../db/pool";
import { Account } from "./types";

type AccountRow = { id: string; owner_id: string; balance_cents: number; currency: string };

function toAccount(row: AccountRow): Account {
  return { id: row.id, ownerId: row.owner_id, balanceCents: row.balance_cents, currency: row.currency };
}

export async function createAccount(account: Account): Promise<void> {
  await getPool().query(
    `INSERT INTO accounts (id, owner_id, balance_cents, currency) VALUES ($1, $2, $3, $4)`,
    [account.id, account.ownerId, account.balanceCents, account.currency]
  );
}

export async function findAccountsByOwner(ownerId: string): Promise<Account[]> {
  const { rows } = await getPool().query<AccountRow>(
    `SELECT id, owner_id, balance_cents, currency FROM accounts WHERE owner_id = $1`,
    [ownerId]
  );
  return rows.map(toAccount);
}

export async function findAccountById(id: string): Promise<Account | undefined> {
  const { rows } = await getPool().query<AccountRow>(
    `SELECT id, owner_id, balance_cents, currency FROM accounts WHERE id = $1`,
    [id]
  );
  return rows[0] && toAccount(rows[0]);
}
