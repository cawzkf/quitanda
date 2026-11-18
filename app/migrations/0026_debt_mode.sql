ALTER TABLE settings ADD COLUMN debt_mode TEXT NOT NULL DEFAULT 'bills' CHECK(debt_mode IN ('bills','early'));
