import Database from "better-sqlite3";
import path from "path";

const dbPath = process.env.DATABASE_FILE ?? path.join(__dirname, "../../data.sqlite3");

export const sqlite = new Database(dbPath);
// WAL needs a real file to put its write-ahead log in, so it isn't
// valid for ":memory:" (used by the test suite) — SQLite just locks up.
if (dbPath !== ":memory:") {
  sqlite.pragma("journal_mode = WAL");
}
sqlite.pragma("foreign_keys = ON");

sqlite.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id TEXT PRIMARY KEY,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('customer', 'teller', 'admin'))
  );

  CREATE TABLE IF NOT EXISTS accounts (
    id TEXT PRIMARY KEY,
    owner_id TEXT NOT NULL REFERENCES users(id),
    balance_cents INTEGER NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
    currency TEXT NOT NULL DEFAULT 'USD'
  );

  -- A deposit has no from_account_id, a withdrawal has no to_account_id,
  -- a transfer has both. actor_id is who performed it, which for a
  -- deposit is the teller/admin, not the account owner.
  CREATE TABLE IF NOT EXISTS transactions (
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'transfer')),
    from_account_id TEXT REFERENCES accounts(id),
    to_account_id TEXT REFERENCES accounts(id),
    amount_cents INTEGER NOT NULL CHECK (amount_cents > 0),
    actor_id TEXT NOT NULL REFERENCES users(id),
    created_at TEXT NOT NULL
  );

  -- Append-only. Captures security-relevant events independent of the
  -- ledger above (e.g. failed logins, role changes) so there's a record
  -- even for actions that don't move money or that fail outright.
  CREATE TABLE IF NOT EXISTS audit_log (
    id TEXT PRIMARY KEY,
    actor_id TEXT REFERENCES users(id),
    action TEXT NOT NULL,
    target TEXT,
    details TEXT,
    created_at TEXT NOT NULL
  );
`);
