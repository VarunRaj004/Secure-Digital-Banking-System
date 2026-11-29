-- Scoped to (key, user_id): the key is client-generated (e.g. a UUID
-- made once per user action, reused across retries of that same
-- action), so two different users could coincidentally pick the same
-- string without colliding.
--
-- response_status/response_body start NULL and are filled in after the
-- real operation completes. The initial INSERT (not an UPDATE) is what
-- makes claiming a key atomic: if two requests race on the same key,
-- the primary key constraint lets only one of them insert the row, so
-- only one of them ever runs the underlying operation.
CREATE TABLE idempotency_keys (
  key TEXT NOT NULL,
  user_id UUID NOT NULL REFERENCES users(id),
  request_hash TEXT NOT NULL,
  response_status INTEGER,
  response_body JSONB,
  created_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (key, user_id)
);
