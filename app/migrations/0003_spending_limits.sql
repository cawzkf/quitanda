-- Additive: existing entries and financial settings are preserved.
ALTER TABLE entries ADD COLUMN card_id TEXT REFERENCES cards(id) ON DELETE SET NULL;
CREATE INDEX entries_card ON entries(card_id);
CREATE TABLE category_limits (
  subject TEXT NOT NULL,
  month TEXT NOT NULL,
  category TEXT NOT NULL,
  amount INTEGER NOT NULL CHECK(amount >= 0 AND amount <= 100000000000),
  PRIMARY KEY(subject, month, category)
);
