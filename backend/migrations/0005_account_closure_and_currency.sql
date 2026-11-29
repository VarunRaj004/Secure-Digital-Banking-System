ALTER TABLE accounts ADD COLUMN closed_at TIMESTAMPTZ;

-- Was an unvalidated free-text default of 'USD' before; now a fixed,
-- honest set rather than pretending to support arbitrary currencies
-- without any real exchange-rate logic behind them.
ALTER TABLE accounts ADD CONSTRAINT accounts_currency_check
  CHECK (currency IN ('USD', 'EUR', 'GBP', 'JPY'));
