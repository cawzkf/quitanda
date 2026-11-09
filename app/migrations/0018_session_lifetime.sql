ALTER TABLE sessions ADD COLUMN created_at INTEGER;
UPDATE sessions SET created_at = expires_at - 1209600000 WHERE created_at IS NULL;
