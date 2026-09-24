-- Execute once on the database pointed to by SESSION_DB_URL, with the migration role.
BEGIN;
CREATE TABLE IF NOT EXISTS whacri_session (
  sid varchar NOT NULL PRIMARY KEY,
  sess json NOT NULL,
  expire timestamp(6) NOT NULL
);
CREATE INDEX IF NOT EXISTS whacri_session_expire_idx ON whacri_session (expire);
COMMIT;
