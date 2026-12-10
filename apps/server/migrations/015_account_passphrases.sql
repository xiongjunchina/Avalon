-- Preserve legacy recovery hashes; their marker remains false until explicitly changed.
ALTER TABLE users ADD COLUMN has_passphrase boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD COLUMN must_change_passphrase boolean NOT NULL DEFAULT false;
ALTER TABLE users ADD CONSTRAINT passphrase_change_requires_passphrase
  CHECK (NOT must_change_passphrase OR (has_passphrase AND recovery_hash IS NOT NULL));
CREATE TABLE account_security_audit (
  id uuid PRIMARY KEY,
  user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  action text NOT NULL CHECK (action IN ('self_passphrase','admin_temporary_passphrase')),
  actor text NOT NULL CHECK (actor IN ('self','admin')),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX account_security_audit_user ON account_security_audit(user_id,created_at DESC);
