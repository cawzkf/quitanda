ALTER TABLE card_payments ADD COLUMN request_key TEXT;
CREATE UNIQUE INDEX card_payment_request ON card_payments(card_id, request_key);
