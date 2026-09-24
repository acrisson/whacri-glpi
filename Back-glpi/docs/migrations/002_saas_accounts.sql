-- PostgreSQL, incremental extension. Apply after the existing application schema and 001_security_audit.sql.
-- Does not merge identities, rewrite IDs, delete rows, or change existing companies' entitlements.
BEGIN;
CREATE TABLE IF NOT EXISTS saas_account (
 id uuid PRIMARY KEY, email varchar(254) NOT NULL UNIQUE, name varchar(160) NOT NULL,
 password_hash varchar(120) NOT NULL, verified boolean NOT NULL DEFAULT false,
 platform_admin boolean NOT NULL DEFAULT false, created_at timestamptz,
 CONSTRAINT ck_saas_email_normalized CHECK (email = lower(trim(email)))
);
CREATE TABLE IF NOT EXISTS saas_membership (
 id uuid PRIMARY KEY, account_id uuid NOT NULL REFERENCES saas_account(id),
 usuario_id bigint NOT NULL UNIQUE REFERENCES usuario(id) ON DELETE CASCADE, active boolean NOT NULL DEFAULT true,
 credential_proof varchar(64), last_access_at timestamptz, UNIQUE(account_id,usuario_id)
);
CREATE INDEX IF NOT EXISTS idx_saas_membership_account ON saas_membership(account_id);
CREATE TABLE IF NOT EXISTS saas_tenant_profile (
 id uuid PRIMARY KEY, empresa_id bigint NOT NULL UNIQUE REFERENCES omni_empresas(id),
 legal_name varchar(255), document varchar(255), phone varchar(255), primary_color varchar(255),
 timezone varchar(255), locale varchar(255), plan varchar(255), subscription_status varchar(255),
 trial_ends_at timestamptz, created_at timestamptz, updated_at timestamptz, onboarding_dismissed boolean NOT NULL DEFAULT false
);
CREATE TABLE IF NOT EXISTS saas_access_session (
 id uuid PRIMARY KEY, token_hash varchar(64) NOT NULL UNIQUE, account_id uuid NOT NULL REFERENCES saas_account(id),
 membership_id uuid REFERENCES saas_membership(id) ON DELETE CASCADE, credential_version varchar(64),
 created_at timestamptz, last_seen_at timestamptz, expires_at timestamptz,
 revoked boolean NOT NULL DEFAULT false, remembered boolean NOT NULL DEFAULT false, user_agent varchar(200)
);
CREATE INDEX IF NOT EXISTS idx_saas_session_account ON saas_access_session(account_id);
CREATE INDEX IF NOT EXISTS idx_saas_session_expiry ON saas_access_session(expires_at);
CREATE TABLE IF NOT EXISTS saas_action_token (
 id uuid PRIMARY KEY, token_hash varchar(64) NOT NULL UNIQUE, account_id uuid NOT NULL REFERENCES saas_account(id),
 pending_tenant_id uuid REFERENCES saas_tenant_profile(id), purpose varchar(20) NOT NULL, expires_at timestamptz, used_at timestamptz
);
CREATE INDEX IF NOT EXISTS idx_saas_action_expiry ON saas_action_token(expires_at);
-- Preserve the existing ability to delete unused users and revoke their sessions automatically.
ALTER TABLE saas_access_session DROP CONSTRAINT IF EXISTS saas_access_session_membership_id_fkey;
ALTER TABLE saas_access_session ADD CONSTRAINT saas_access_session_membership_id_fkey FOREIGN KEY (membership_id) REFERENCES saas_membership(id) ON DELETE CASCADE;
ALTER TABLE saas_membership DROP CONSTRAINT IF EXISTS saas_membership_usuario_id_fkey;
ALTER TABLE saas_membership ADD CONSTRAINT saas_membership_usuario_id_fkey FOREIGN KEY (usuario_id) REFERENCES usuario(id) ON DELETE CASCADE;
ALTER TABLE security_audit ALTER COLUMN action TYPE varchar(48);
COMMIT;
-- Rollback: deploy the prior code first. Preserve these tables for recovery/audit;
-- no automatic destructive DOWN migration is supplied.
