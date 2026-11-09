-- Additive: card installment label such as "3/10"; NULL for single payments and manual entries.
ALTER TABLE entries ADD COLUMN installment TEXT;
