CREATE TABLE IF NOT EXISTS aiden_profile_backups (
  id TEXT PRIMARY KEY,
  remote_profile_id TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  raw_profile_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS aiden_profile_backups_title
  ON aiden_profile_backups (title);
