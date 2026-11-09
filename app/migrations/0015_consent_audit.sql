-- Consent details from the provider, and an append-only audit trail of every access to bank data.
ALTER TABLE bank_connections ADD COLUMN consent_granted_at TEXT;
ALTER TABLE bank_connections ADD COLUMN consent_expires_at TEXT;
ALTER TABLE bank_connections ADD COLUMN products TEXT NOT NULL DEFAULT '[]';
ALTER TABLE bank_connections ADD COLUMN data_purged_at TEXT;
CREATE TABLE audit_events (
  id TEXT PRIMARY KEY,
  owner_id TEXT NOT NULL,
  connection_id TEXT,
  institution TEXT NOT NULL DEFAULT '',
  action TEXT NOT NULL CHECK(action IN ('connect','sync','revoke','expire','purge','denied')),
  scope TEXT NOT NULL DEFAULT '[]',
  result TEXT NOT NULL CHECK(result IN ('ok','error','denied')),
  detail TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now'))
);
CREATE INDEX audit_events_owner ON audit_events(owner_id, created_at);
CREATE TRIGGER audit_events_no_update BEFORE UPDATE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;
CREATE TRIGGER audit_events_no_delete BEFORE DELETE ON audit_events
BEGIN
  SELECT RAISE(ABORT, 'audit_events is append-only');
END;
