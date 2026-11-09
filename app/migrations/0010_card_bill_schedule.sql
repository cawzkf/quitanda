-- Additive: JSON list of {month, amount} bills for bank-linked cards; open bill first.
ALTER TABLE cards ADD COLUMN bill_schedule TEXT;
