CREATE TABLE IF NOT EXISTS research_snapshots (
  id TEXT PRIMARY KEY,
  coffee_id TEXT NOT NULL REFERENCES coffees(id),
  query TEXT NOT NULL,
  provider TEXT NOT NULL,
  sources_json TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS research_sources (
  id TEXT PRIMARY KEY,
  snapshot_id TEXT NOT NULL REFERENCES research_snapshots(id),
  url TEXT NOT NULL,
  title TEXT NOT NULL,
  snippet TEXT NOT NULL,
  published_at TEXT,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS research_snapshots_coffee_created_at
  ON research_snapshots (coffee_id, created_at DESC);

CREATE INDEX IF NOT EXISTS research_sources_snapshot_id
  ON research_sources (snapshot_id);

ALTER TABLE brew_recipes ADD COLUMN proposal_group_id TEXT;
ALTER TABLE brew_recipes ADD COLUMN proposal_title TEXT;
ALTER TABLE brew_recipes ADD COLUMN variation TEXT;
ALTER TABLE brew_recipes ADD COLUMN hypothesis TEXT;
ALTER TABLE brew_recipes ADD COLUMN taste_target TEXT;
ALTER TABLE brew_recipes ADD COLUMN rationale TEXT;
ALTER TABLE brew_recipes ADD COLUMN experiment TEXT;
ALTER TABLE brew_recipes ADD COLUMN confidence TEXT;
ALTER TABLE brew_recipes ADD COLUMN risk TEXT;
ALTER TABLE brew_recipes ADD COLUMN source_ids_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE brew_recipes ADD COLUMN research_snapshot_id TEXT;
ALTER TABLE brew_recipes ADD COLUMN llm_model TEXT;
ALTER TABLE brew_recipes ADD COLUMN prompt_version TEXT;
ALTER TABLE brew_recipes ADD COLUMN selected INTEGER NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS brew_recipes_proposal_group_id
  ON brew_recipes (proposal_group_id, created_at DESC);
