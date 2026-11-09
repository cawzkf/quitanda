-- Additive: pending card purchases are replaced on every sync; merchant categories are remembered per person.
ALTER TABLE entries ADD COLUMN bank_pending INTEGER NOT NULL DEFAULT 0 CHECK(bank_pending IN (0,1));
CREATE TABLE merchant_categories (
  owner_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  merchant TEXT NOT NULL,
  category TEXT NOT NULL,
  PRIMARY KEY(owner_id, merchant)
);
