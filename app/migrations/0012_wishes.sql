-- Planned purchases; installments = 1 means paying at once.
CREATE TABLE wishes (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  space_id TEXT REFERENCES spaces(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  price INTEGER NOT NULL CHECK(price > 0 AND price <= 100000000000),
  installments INTEGER NOT NULL DEFAULT 1 CHECK(installments BETWEEN 1 AND 48),
  monthly_rate INTEGER NOT NULL DEFAULT 0 CHECK(monthly_rate BETWEEN 0 AND 10000),
  card_id TEXT REFERENCES cards(id) ON DELETE SET NULL,
  target_date TEXT NOT NULL,
  link TEXT NOT NULL DEFAULT '',
  note TEXT NOT NULL DEFAULT '',
  simulate INTEGER NOT NULL DEFAULT 0 CHECK(simulate IN (0,1)),
  bought_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX wishes_owner ON wishes(owner_id);
CREATE INDEX wishes_space ON wishes(space_id);
