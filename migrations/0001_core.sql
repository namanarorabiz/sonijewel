
PRAGMA foreign_keys=ON;
CREATE TABLE users(id INTEGER PRIMARY KEY CHECK(id=1), username TEXT NOT NULL UNIQUE, password_hash TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE sessions(token_hash TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id), expires_at INTEGER NOT NULL);
CREATE TABLE login_limits(key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, expires_at INTEGER NOT NULL);
CREATE TABLE settings(key TEXT PRIMARY KEY,value TEXT NOT NULL);
CREATE TABLE rates(id TEXT PRIMARY KEY, effective_at TEXT NOT NULL, gold INTEGER NOT NULL CHECK(gold>0), silver INTEGER NOT NULL CHECK(silver>0), gold_basis INTEGER NOT NULL CHECK(gold_basis BETWEEN 1 AND 1000), silver_basis INTEGER NOT NULL CHECK(silver_basis BETWEEN 1 AND 1000));
CREATE INDEX rates_effective ON rates(effective_at DESC);
CREATE TABLE parties(id TEXT PRIMARY KEY,name TEXT NOT NULL,type TEXT NOT NULL CHECK(type IN ('customer','supplier','karigar')),phone TEXT NOT NULL DEFAULT '',email TEXT NOT NULL DEFAULT '',address TEXT NOT NULL DEFAULT '',gstin TEXT NOT NULL DEFAULT '',notes TEXT NOT NULL DEFAULT '',created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX parties_type ON parties(type,name);
CREATE TABLE accounts(code TEXT PRIMARY KEY, label TEXT NOT NULL, kind TEXT NOT NULL);
INSERT INTO accounts VALUES
 ('cash','Cash','asset'),('bank','Bank','asset'),('upi','UPI clearing','asset'),('card','Card clearing','asset'),
 ('ar','Accounts receivable','asset'),('ap','Accounts payable','liability'),('advance','Customer advances','liability'),
 ('finished','Finished jewellery','asset'),('raw','Raw metal','asset'),('wip','Work in progress','asset'),
 ('gstinput','GST input','asset'),('cgst','CGST output','liability'),('sgst','SGST output','liability'),('igst','IGST output','liability'),
 ('sales','Sales revenue','revenue'),('cogs','Cost of goods sold','expense'),('expense','Operating expenses','expense'),
 ('income','Other income','revenue'),('capital','Owner capital','equity'),('drawings','Owner drawings','equity'),('adjust','Inventory adjustments','expense');
CREATE TABLE transactions(id TEXT PRIMARY KEY, reference TEXT NOT NULL UNIQUE, type TEXT NOT NULL, date TEXT NOT NULL, party_id TEXT REFERENCES parties(id), description TEXT NOT NULL, amount INTEGER NOT NULL, method TEXT NOT NULL DEFAULT '', data TEXT NOT NULL CHECK(json_valid(data)), reverses TEXT UNIQUE REFERENCES transactions(id), posted_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX tx_date ON transactions(date DESC,posted_at DESC);
CREATE INDEX tx_party ON transactions(party_id,date);
CREATE TABLE journal_lines(id INTEGER PRIMARY KEY, transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE, account TEXT NOT NULL REFERENCES accounts(code), amount INTEGER NOT NULL CHECK(amount<>0), party_id TEXT REFERENCES parties(id));
CREATE INDEX journal_account ON journal_lines(account,party_id,transaction_id);
CREATE TABLE jewellery(id TEXT PRIMARY KEY, sku TEXT NOT NULL UNIQUE, barcode TEXT UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL, metal TEXT NOT NULL CHECK(metal IN ('Gold','Silver')), purity INTEGER NOT NULL CHECK(purity BETWEEN 1 AND 1000), gross INTEGER NOT NULL CHECK(gross>0), stone INTEGER NOT NULL DEFAULT 0, deductions INTEGER NOT NULL DEFAULT 0, fine INTEGER NOT NULL CHECK(fine>0), cost INTEGER NOT NULL CHECK(cost>=0), price INTEGER NOT NULL CHECK(price>=0), huid TEXT NOT NULL DEFAULT '', supplier_id TEXT REFERENCES parties(id), photo TEXT NOT NULL DEFAULT '', location TEXT NOT NULL DEFAULT 'Showroom', notes TEXT NOT NULL DEFAULT '', status TEXT NOT NULL DEFAULT 'Available', created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE INDEX jewellery_filter ON jewellery(metal,status,category);
CREATE TABLE raw_stock(id TEXT PRIMARY KEY, metal TEXT NOT NULL, purity INTEGER NOT NULL, grade TEXT NOT NULL, fine INTEGER NOT NULL CHECK(fine>=0), cost INTEGER NOT NULL CHECK(cost>=0), UNIQUE(metal,purity,grade));
CREATE TABLE jobs(id TEXT PRIMARY KEY,party_id TEXT NOT NULL REFERENCES parties(id),name TEXT NOT NULL,metal TEXT NOT NULL,expected TEXT NOT NULL,fine INTEGER NOT NULL CHECK(fine>=0),cost INTEGER NOT NULL CHECK(cost>=0),status TEXT NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE orders(id TEXT PRIMARY KEY,party_id TEXT NOT NULL REFERENCES parties(id),name TEXT NOT NULL,metal TEXT NOT NULL,purity INTEGER NOT NULL,weight INTEGER NOT NULL,rate INTEGER NOT NULL,making INTEGER NOT NULL,expected TEXT NOT NULL,status TEXT NOT NULL,karigar_id TEXT REFERENCES parties(id),notes TEXT NOT NULL,credit INTEGER NOT NULL CHECK(credit>=0),created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE inventory_movements(id INTEGER PRIMARY KEY,transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE, item_id TEXT REFERENCES jewellery(id), lot_id TEXT REFERENCES raw_stock(id), job_id TEXT REFERENCES jobs(id), fine INTEGER NOT NULL, cost INTEGER NOT NULL CHECK(cost<>-9223372036854775808), before_status TEXT, after_status TEXT);
CREATE INDEX movements_item ON inventory_movements(item_id,transaction_id);
CREATE INDEX movements_lot ON inventory_movements(lot_id,transaction_id);
CREATE INDEX movements_job ON inventory_movements(job_id,transaction_id);
CREATE TABLE metal_lines(id INTEGER PRIMARY KEY,transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE,metal TEXT NOT NULL, account TEXT NOT NULL,party_id TEXT REFERENCES parties(id),fine INTEGER NOT NULL CHECK(fine<>0));
CREATE INDEX metal_party ON metal_lines(party_id,metal);
CREATE TABLE audit(id INTEGER PRIMARY KEY, action TEXT NOT NULL, entity TEXT NOT NULL, created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE backups(id TEXT PRIMARY KEY,sha256 TEXT NOT NULL,bytes INTEGER NOT NULL,created_at TEXT DEFAULT CURRENT_TIMESTAMP);
CREATE TABLE guards(ok INTEGER CHECK(ok=1));
CREATE TABLE supplier_invoices(party_id TEXT NOT NULL REFERENCES parties(id),number TEXT NOT NULL COLLATE NOCASE, transaction_id TEXT NOT NULL REFERENCES transactions(id) ON DELETE CASCADE, PRIMARY KEY(party_id,number));
INSERT INTO accounts VALUES ('ar-metal','Metal receivable at agreed value','asset'),('ap-metal','Metal payable at agreed value','liability');
