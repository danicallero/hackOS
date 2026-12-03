-- DELTA(H10, H12): staff let an existing account, with no response or only a
-- draft, submit one form outside its window. The row is consumed on submit;
-- revocation deletes it (history lives in audit_log).
CREATE TABLE application_late_grants (
  application_id integer NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  user_id integer NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  auto_accept boolean NOT NULL DEFAULT false,
  expires_at timestamptz,
  created_by integer REFERENCES users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (application_id, user_id)
);

CREATE INDEX application_late_grants_user_idx ON application_late_grants (user_id);

CREATE TRIGGER set_updated_at BEFORE UPDATE ON application_late_grants
  FOR EACH ROW EXECUTE FUNCTION set_updated_at();
