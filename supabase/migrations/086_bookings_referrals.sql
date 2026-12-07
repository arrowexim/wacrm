-- ============================================================
-- 086: Bookings and referrals, for any business.
--
-- * Bookings: buyers book a video call or visit on a public page
--   (/b/<token>) from the business's open hours. One booking per slot.
-- * Referrals: a buyer's own link (/r/<code>); a lead that comes
--   through it is marked as referred, and the owner is told to give
--   the reward when it is won.
-- ============================================================

ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_enabled BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_kinds TEXT[] NOT NULL DEFAULT ARRAY['Video call'];
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_minutes SMALLINT NOT NULL DEFAULT 30 CHECK (booking_minutes BETWEEN 10 AND 240);
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_days SMALLINT[] NOT NULL DEFAULT ARRAY[1,2,3,4,5,6]::SMALLINT[];
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_start SMALLINT NOT NULL DEFAULT 600 CHECK (booking_start BETWEEN 0 AND 1439);
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_end SMALLINT NOT NULL DEFAULT 1080 CHECK (booking_end BETWEEN 1 AND 1440);
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_ahead_days SMALLINT NOT NULL DEFAULT 14 CHECK (booking_ahead_days BETWEEN 1 AND 90);
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS booking_notice_hours SMALLINT NOT NULL DEFAULT 3 CHECK (booking_notice_hours BETWEEN 0 AND 168);
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS referral_reward TEXT;

CREATE TABLE IF NOT EXISTS bookings (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE SET NULL,
  name TEXT NOT NULL,
  phone TEXT,
  email TEXT,
  kind TEXT NOT NULL,
  starts_at TIMESTAMPTZ NOT NULL,
  ends_at TIMESTAMPTZ NOT NULL,
  note TEXT,
  status TEXT NOT NULL DEFAULT 'booked' CHECK (status IN ('booked', 'cancelled', 'done')),
  reminded_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS bookings_one_per_slot ON bookings(account_id, starts_at) WHERE status = 'booked';
CREATE INDEX IF NOT EXISTS idx_bookings_upcoming ON bookings(account_id, starts_at) WHERE status = 'booked';
ALTER TABLE bookings ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS bookings_select ON bookings;
CREATE POLICY bookings_select ON bookings FOR SELECT USING (public.is_account_member(account_id));

CREATE TABLE IF NOT EXISTS referral_codes (
  code TEXT PRIMARY KEY,
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lead_id UUID REFERENCES leads(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, lead_id)
);
ALTER TABLE referral_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS referral_codes_select ON referral_codes;
CREATE POLICY referral_codes_select ON referral_codes FOR SELECT USING (public.is_account_member(account_id));

ALTER TABLE leads ADD COLUMN IF NOT EXISTS referred_by UUID REFERENCES leads(id) ON DELETE SET NULL;

CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM raw_lots WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM production_batches WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_items WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_moves WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quotations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM products WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM product_variants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM inventory_moves WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM leads WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tasks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM sales_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM sales_channels WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM channel_listings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM channel_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_feeds WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM invoice_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM invoices WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM production_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM production_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM finance_entries WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM price_tiers WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM resellers WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM standing_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM team_messages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM complaints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM bot_photos WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM catalogue_links WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM buyer_portal_links WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM buyer_outbox WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_activities WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM push_devices WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notification_prefs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM product_feeds WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_capture WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_offers WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM bookings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM referral_codes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM buyer_agent_settings WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;
REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;

-- Bookings add a task at the booked time.
ALTER TABLE tasks DROP CONSTRAINT IF EXISTS tasks_source_check;
ALTER TABLE tasks ADD CONSTRAINT tasks_source_check CHECK (source IN ('manual', 'followup_agent', 'reorder', 'standing_order', 'stock_agent', 'complaint', 'booking'));
