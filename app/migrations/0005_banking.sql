CREATE TABLE bank_connections (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  item_id TEXT NOT NULL UNIQUE,
  connector_name TEXT NOT NULL,
  status TEXT NOT NULL,
  last_synced_at TEXT,
  lock_token TEXT,
  lock_until INTEGER NOT NULL DEFAULT 0,
  disconnected_at TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX bank_connections_owner ON bank_connections(owner_id);
CREATE TABLE bank_accounts (
  id TEXT PRIMARY KEY,
  connection_id TEXT NOT NULL REFERENCES bank_connections(id),
  owner_id TEXT NOT NULL REFERENCES users(id),
  provider_account_id TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  type TEXT NOT NULL,
  currency TEXT NOT NULL,
  balance INTEGER NOT NULL,
  number_masked TEXT NOT NULL,
  last_synced_at TEXT NOT NULL
);
CREATE INDEX bank_accounts_owner ON bank_accounts(owner_id);
ALTER TABLE entries ADD COLUMN bank_account_id TEXT REFERENCES bank_accounts(id);
ALTER TABLE entries ADD COLUMN bank_transaction_id TEXT;
ALTER TABLE entries ADD COLUMN bank_active INTEGER NOT NULL DEFAULT 1 CHECK(bank_active IN (0,1));
CREATE UNIQUE INDEX bank_entry_identity ON entries(bank_account_id,bank_transaction_id);
ALTER TABLE settings ADD COLUMN manual_opening_balance INTEGER NOT NULL DEFAULT 0;
