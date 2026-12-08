CREATE TABLE IF NOT EXISTS operation_log_v2 (
  id TEXT PRIMARY KEY,
  operation_id TEXT NOT NULL,
  operation TEXT NOT NULL,
  tool_name TEXT NOT NULL,
  idempotency_key TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'unknown')),
  input_json_redacted TEXT NOT NULL,
  output_json_redacted TEXT,
  error_code TEXT,
  error_message TEXT,
  started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  finished_at TEXT,
  request_json TEXT,
  response_json TEXT,
  remote_id TEXT,
  error TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT OR IGNORE INTO operation_log_v2
  (id, operation_id, operation, tool_name, idempotency_key, status,
   input_json_redacted, output_json_redacted, error_message, request_json,
   response_json, remote_id, error, created_at, updated_at)
SELECT id, id, operation, COALESCE(operation, 'unknown'), idempotency_key, status,
       request_json, response_json, error, request_json, response_json,
       remote_id, error, created_at, updated_at
FROM operation_log;

DROP TABLE operation_log;
ALTER TABLE operation_log_v2 RENAME TO operation_log;

CREATE INDEX IF NOT EXISTS operation_log_tool_started_at
  ON operation_log (tool_name, started_at DESC);

CREATE TABLE IF NOT EXISTS coffees (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  roaster TEXT,
  origin TEXT,
  region TEXT,
  producer TEXT,
  variety TEXT,
  process TEXT,
  roast_level TEXT,
  roast_date TEXT,
  tasting_notes_json TEXT NOT NULL DEFAULT '[]',
  label_raw_text TEXT,
  provenance_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS brew_recipes (
  id TEXT PRIMARY KEY,
  coffee_id TEXT NOT NULL REFERENCES coffees(id),
  status TEXT NOT NULL CHECK (status IN ('draft', 'applied', 'archived')),
  water_ml INTEGER NOT NULL,
  dose_g REAL NOT NULL,
  ratio REAL NOT NULL,
  grinder_model TEXT NOT NULL,
  grinder_setting TEXT NOT NULL,
  temperature_c REAL NOT NULL,
  bloom_enabled INTEGER NOT NULL,
  bloom_ratio REAL NOT NULL,
  bloom_duration_s INTEGER NOT NULL,
  pulse_count INTEGER NOT NULL,
  pulses_json TEXT NOT NULL,
  recipe_payload_json TEXT NOT NULL,
  source TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS brew_recipes_coffee_created_at
  ON brew_recipes (coffee_id, created_at DESC);

CREATE TABLE IF NOT EXISTS aiden_profiles (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES brew_recipes(id),
  remote_profile_id TEXT,
  title TEXT NOT NULL,
  payload_json TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('pending', 'succeeded', 'failed', 'unknown')),
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX IF NOT EXISTS aiden_profiles_recipe_id
  ON aiden_profiles (recipe_id);

CREATE TABLE IF NOT EXISTS brew_runs (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES brew_recipes(id),
  status TEXT NOT NULL CHECK (status IN ('planned', 'started', 'completed', 'rated', 'abandoned')),
  started_at TEXT,
  finished_at TEXT,
  actual_water_ml INTEGER NOT NULL,
  actual_dose_g REAL NOT NULL,
  actual_grinder_setting TEXT NOT NULL,
  brew_time_s INTEGER NOT NULL,
  rating INTEGER,
  feedback_raw_text TEXT,
  feedback_json TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS brew_runs_recipe_created_at
  ON brew_runs (recipe_id, created_at DESC);

CREATE TABLE IF NOT EXISTS dial_in_adjustments (
  id TEXT PRIMARY KEY,
  recipe_id TEXT NOT NULL REFERENCES brew_recipes(id),
  brew_run_id TEXT NOT NULL REFERENCES brew_runs(id),
  previous_setting TEXT NOT NULL,
  next_setting TEXT NOT NULL,
  direction TEXT NOT NULL CHECK (direction IN ('finer', 'coarser')),
  reason TEXT NOT NULL,
  confidence TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
