CREATE TABLE users (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('customer', 'teller', 'admin'))
);

CREATE TABLE accounts (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id),
  balance_cents BIGINT NOT NULL DEFAULT 0 CHECK (balance_cents >= 0),
  currency TEXT NOT NULL DEFAULT 'USD'
);

-- A deposit has no from_account_id, a withdrawal has no to_account_id,
-- a transfer has both. actor_id is who performed it, which for a
-- deposit is the teller/admin, not the account owner.
CREATE TABLE transactions (
  id UUID PRIMARY KEY,
  type TEXT NOT NULL CHECK (type IN ('deposit', 'withdrawal', 'transfer')),
  from_account_id UUID REFERENCES accounts(id),
  to_account_id UUID REFERENCES accounts(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  actor_id UUID NOT NULL REFERENCES users(id),
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_transactions_from_account ON transactions(from_account_id);
CREATE INDEX idx_transactions_to_account ON transactions(to_account_id);

-- Append-only. Captures security-relevant events independent of the
-- ledger above (e.g. failed logins, role changes) so there's a record
-- even for actions that don't move money or that fail outright.
CREATE TABLE audit_log (
  id UUID PRIMARY KEY,
  actor_id UUID REFERENCES users(id),
  action TEXT NOT NULL,
  target TEXT,
  details JSONB,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_audit_log_created_at ON audit_log(created_at DESC);
