CREATE TABLE drafts(id TEXT PRIMARY KEY, type TEXT NOT NULL, date TEXT NOT NULL, party_id TEXT REFERENCES parties(id), data TEXT NOT NULL CHECK(json_valid(data)), updated_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX drafts_updated ON drafts(updated_at DESC);
ALTER TABLE orders ADD COLUMN photo TEXT NOT NULL DEFAULT '';
ALTER TABLE orders ADD COLUMN rate_terms TEXT NOT NULL DEFAULT '';
