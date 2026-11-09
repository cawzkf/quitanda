-- Per-person choice: discard a connection's imported data automatically when its consent expires.
ALTER TABLE users ADD COLUMN purge_on_expiry INTEGER NOT NULL DEFAULT 1 CHECK(purge_on_expiry IN (0,1));
