PRAGMA foreign_keys = ON;
CREATE TABLE users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE COLLATE NOCASE,
  name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_user ON sessions(user_id);
CREATE TABLE spaces (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL
);
CREATE TABLE members (
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  role TEXT NOT NULL CHECK(role IN ('owner','member')),
  PRIMARY KEY(space_id, user_id)
);
CREATE TABLE invites (
  id TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  created_by TEXT NOT NULL REFERENCES users(id),
  expires_at INTEGER NOT NULL,
  accepted_by TEXT REFERENCES users(id)
);
CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  space_id TEXT REFERENCES spaces(id),
  kind TEXT NOT NULL CHECK(kind IN ('income','expense')),
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0 AND amount <= 100000000000),
  date TEXT NOT NULL,
  import_key TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
  UNIQUE(owner_id, import_key)
);
CREATE INDEX entries_personal ON entries(owner_id, date);
CREATE INDEX entries_shared ON entries(space_id, date);
CREATE TABLE bills (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  space_id TEXT REFERENCES spaces(id),
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount > 0 AND amount <= 100000000000),
  due_date TEXT NOT NULL,
  paid_entry_id TEXT UNIQUE REFERENCES entries(id) ON DELETE SET NULL
);
CREATE INDEX bills_owner ON bills(owner_id);
CREATE INDEX bills_space ON bills(space_id);
CREATE TABLE cards (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL REFERENCES users(id),
  space_id TEXT REFERENCES spaces(id),
  name TEXT NOT NULL,
  last_four TEXT NOT NULL DEFAULT '',
  credit_limit INTEGER NOT NULL DEFAULT 0 CHECK(credit_limit >= 0),
  debt INTEGER NOT NULL DEFAULT 0 CHECK(debt >= 0),
  initial_debt INTEGER NOT NULL DEFAULT 0 CHECK(initial_debt >= debt),
  monthly_rate INTEGER NOT NULL DEFAULT 0 CHECK(monthly_rate BETWEEN 0 AND 10000),
  due_day INTEGER NOT NULL CHECK(due_day BETWEEN 1 AND 31),
  color TEXT NOT NULL DEFAULT '#2e7d4f'
);
CREATE INDEX cards_owner ON cards(owner_id);
CREATE INDEX cards_space ON cards(space_id);
CREATE TABLE card_payments (
  id TEXT PRIMARY KEY,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE CASCADE,
  entry_id TEXT NOT NULL UNIQUE REFERENCES entries(id) ON DELETE RESTRICT,
  amount INTEGER NOT NULL CHECK(amount > 0),
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE TABLE settings (
  subject TEXT PRIMARY KEY,
  budget INTEGER NOT NULL DEFAULT 0 CHECK(budget >= 0),
  debt_budget INTEGER NOT NULL DEFAULT 0 CHECK(debt_budget >= 0),
  opening_balance INTEGER NOT NULL DEFAULT 0,
  monthly_income INTEGER NOT NULL DEFAULT 0 CHECK(monthly_income >= 0),
  strategy TEXT NOT NULL DEFAULT 'avalanche' CHECK(strategy IN ('avalanche','snowball'))
);
CREATE TABLE messages (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  subject TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('user','assistant')),
  content TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX messages_user ON messages(user_id, subject, created_at);
CREATE TABLE rate_limits (
  key TEXT PRIMARY KEY,
  hits INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
