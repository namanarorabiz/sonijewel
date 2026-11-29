
CREATE TABLE IF NOT EXISTS storage_objects (
    object_key TEXT PRIMARY KEY,
    content_type TEXT NOT NULL,
    sha256 TEXT,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS storage_chunks (
    object_key TEXT NOT NULL,
    chunk_index INTEGER NOT NULL,
    content BLOB NOT NULL,
    PRIMARY KEY (object_key, chunk_index),
    FOREIGN KEY (object_key)
        REFERENCES storage_objects(object_key)
        ON DELETE CASCADE
);
