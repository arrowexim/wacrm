-- ============================================================
-- 088_email_verification.sql — bulk email verification
--
-- Two layers:
--   1. Free in-house checks (syntax, typo fix, disposable domain,
--      role address, MX record) — run in app code, no table needed.
--   2. A paid mailbox check through the account's own verifier key
--      (MillionVerifier). Bring-your-own-key, like ai_configs: every
--      Sellora workspace pastes its own key, stored AES-256-GCM-
--      encrypted with ENCRYPTION_KEY and never returned to the client.
--
-- Contacts get the result columns so campaigns can send to
-- `email_status = 'valid'` only.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE TABLE IF NOT EXISTS email_verifier_configs (
  id           uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id   uuid NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  created_by   uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider     text NOT NULL DEFAULT 'millionverifier'
                 CHECK (provider IN ('millionverifier')),
  api_key      text NOT NULL,              -- AES-256-GCM-encrypted
  is_active    boolean NOT NULL DEFAULT true,
  created_at   timestamptz NOT NULL DEFAULT now(),
  updated_at   timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE email_verifier_configs ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS email_verifier_configs_select ON email_verifier_configs;
CREATE POLICY email_verifier_configs_select ON email_verifier_configs FOR SELECT
  USING (is_account_member(account_id));

DROP POLICY IF EXISTS email_verifier_configs_insert ON email_verifier_configs;
CREATE POLICY email_verifier_configs_insert ON email_verifier_configs FOR INSERT
  WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS email_verifier_configs_update ON email_verifier_configs;
CREATE POLICY email_verifier_configs_update ON email_verifier_configs FOR UPDATE
  USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS email_verifier_configs_delete ON email_verifier_configs;
CREATE POLICY email_verifier_configs_delete ON email_verifier_configs FOR DELETE
  USING (is_account_member(account_id, 'admin'));

CREATE OR REPLACE FUNCTION public.update_email_verifier_configs_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS email_verifier_configs_updated_at ON email_verifier_configs;
CREATE TRIGGER email_verifier_configs_updated_at
  BEFORE UPDATE ON email_verifier_configs
  FOR EACH ROW
  EXECUTE FUNCTION public.update_email_verifier_configs_updated_at();

-- ------------------------------------------------------------
-- Result columns on contacts.
--   email_status       valid | invalid | catch_all | risky | unknown
--                      (NULL = never checked)
--   email_check_reason short machine reason: syntax, no_mx, disposable,
--                      role, mailbox_ok, mailbox_invalid, ...
--   email_suggestion   "did you mean" fix (gmial.com → gmail.com)
--   email_verified_at  when the last check ran (re-check after 90 days)
-- ------------------------------------------------------------
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email_status text
  CHECK (email_status IS NULL OR email_status IN ('valid', 'invalid', 'catch_all', 'risky', 'unknown'));
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email_check_reason text;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email_suggestion text;
ALTER TABLE contacts ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;

CREATE INDEX IF NOT EXISTS idx_contacts_email_status
  ON contacts (account_id, email_status);

-- A changed email address must be re-checked: clear the old verdict.
CREATE OR REPLACE FUNCTION public.reset_contact_email_status()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.email IS DISTINCT FROM OLD.email THEN
    NEW.email_status = NULL;
    NEW.email_check_reason = NULL;
    NEW.email_suggestion = NULL;
    NEW.email_verified_at = NULL;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS contacts_reset_email_status ON contacts;
CREATE TRIGGER contacts_reset_email_status
  BEFORE UPDATE OF email ON contacts
  FOR EACH ROW
  EXECUTE FUNCTION public.reset_contact_email_status();
