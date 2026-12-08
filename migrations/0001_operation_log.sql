CREATE TABLE IF NOT EXISTS operation_log (
  id TEXT PRIMARY KEY,
  operation TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'unknown')),
  request_json TEXT NOT NULL,
  response_json TEXT,
  remote_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS operation_log_operation_created_at
  ON operation_log (operation, created_at DESC);
