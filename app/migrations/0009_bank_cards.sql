-- Additive: manual cards keep bank_account_id NULL.
ALTER TABLE cards ADD COLUMN bank_account_id TEXT REFERENCES bank_accounts(id);
CREATE UNIQUE INDEX cards_bank_account ON cards(bank_account_id);
