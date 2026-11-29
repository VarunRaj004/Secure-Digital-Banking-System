-- Stores a hash of the token, never the raw value — same reasoning as
-- password_hash on users. Rotated on every use (see refreshTokens.repo),
-- so a stolen cookie that gets refreshed once invalidates itself for
-- the legitimate user's next refresh, not just the attacker's.
CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY,
  user_id UUID NOT NULL REFERENCES users(id),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
