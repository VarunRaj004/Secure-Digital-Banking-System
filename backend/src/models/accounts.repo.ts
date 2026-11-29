import { getPool } from "../db/pool";
import { Account, Currency } from "./types";

type AccountRow = {
  id: string;
  owner_id: string;
  balance_cents: number;
  currency: Currency;
  closed_at: string | null;
};

const ACCOUNT_COLUMNS = "id, owner_id, balance_cents, currency, closed_at";

function toAccount(row: AccountRow): Account {
  return {
    id: row.id,
    ownerId: row.owner_id,
    balanceCents: row.balance_cents,
    currency: row.currency,
    closedAt: row.closed_at,
  };
}

export async function createAccount(account: Account): Promise<void> {
  await getPool().query(
    `INSERT INTO accounts (id, owner_id, balance_cents, currency) VALUES ($1, $2, $3, $4)`,
    [account.id, account.ownerId, account.balanceCents, account.currency]
  );
}

export async function findAccountsByOwner(ownerId: string): Promise<Account[]> {
  const { rows } = await getPool().query<AccountRow>(
    `SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE owner_id = $1`,
    [ownerId]
  );
  return rows.map(toAccount);
}

export async function findAccountById(id: string): Promise<Account | undefined> {
  const { rows } = await getPool().query<AccountRow>(`SELECT ${ACCOUNT_COLUMNS} FROM accounts WHERE id = $1`, [id]);
  return rows[0] && toAccount(rows[0]);
}

export class AccountNotEmptyError extends Error {}

// Atomic: the zero-balance check and the close happen in the same
// statement (WHERE balance_cents = 0), so a deposit racing a close
// request can't result in a closed account with money still in it —
// either this UPDATE sees the deposit and refuses, or it doesn't and
// commits before the deposit does, and the deposit's own target lookup
// would then see it closed (once routes check closedAt).
export async function closeAccount(id: string): Promise<Account> {
  const { rows } = await getPool().query<AccountRow>(
    `UPDATE accounts SET closed_at = now() WHERE id = $1 AND closed_at IS NULL AND balance_cents = 0
     RETURNING ${ACCOUNT_COLUMNS}`,
    [id]
  );
  if (!rows[0]) throw new AccountNotEmptyError();
  return toAccount(rows[0]);
}
