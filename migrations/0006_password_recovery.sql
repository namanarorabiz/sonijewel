CREATE TABLE IF NOT EXISTS owner_recovery (
    id INTEGER PRIMARY KEY CHECK (id = 1),
    recovery_hash TEXT NOT NULL,
    updated_at TEXT NOT NULL
        DEFAULT CURRENT_TIMESTAMP
);
