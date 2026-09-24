-- Recovery for users created by a company administrator before their first SaaS login.
CREATE TABLE IF NOT EXISTS saas_user_recovery_token (
  id uuid PRIMARY KEY,
  token_hash varchar(64) NOT NULL UNIQUE,
  credential_proof varchar(64) NOT NULL,
  usuario_id bigint NOT NULL REFERENCES usuario(id),
  expires_at timestamptz NOT NULL,
  used_at timestamptz
);
