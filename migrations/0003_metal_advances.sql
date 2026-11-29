ALTER TABLE orders ADD COLUMN advance_fine INTEGER NOT NULL DEFAULT 0 CHECK(advance_fine>=0);
ALTER TABLE orders ADD COLUMN advance_value INTEGER NOT NULL DEFAULT 0 CHECK(advance_value>=0);
ALTER TABLE orders ADD COLUMN advance_purity INTEGER NOT NULL DEFAULT 999 CHECK(advance_purity BETWEEN 1 AND 1000);
INSERT INTO accounts VALUES ('advance-metal','Customer metal advances at agreed value','liability');
