CREATE TABLE scheduled_transfers (
  id UUID PRIMARY KEY,
  owner_id UUID NOT NULL REFERENCES users(id),
  from_account_id UUID NOT NULL REFERENCES accounts(id),
  to_account_id UUID NOT NULL REFERENCES accounts(id),
  amount_cents BIGINT NOT NULL CHECK (amount_cents > 0),
  recurrence TEXT NOT NULL CHECK (recurrence IN ('once', 'daily', 'weekly', 'monthly')),
  next_run_at TIMESTAMPTZ NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  last_error TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_scheduled_transfers_due ON scheduled_transfers(next_run_at) WHERE active;
