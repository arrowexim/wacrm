-- ============================================================
-- 114: Store settings like Shopify's
-- * Shipping and delivery: zones by country, rates (flat, by weight,
--   by order value, free over), delivery times, local pickup.
-- * Taxes and duties: tax by country/state, prices with or without tax,
--   tax on shipping, import duties paid by the buyer on delivery (DDU)
--   or collected at checkout (DDP).
-- * Customer accounts: buyers sign in to the store with an emailed code,
--   see their orders and keep their address.
-- ============================================================

ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS shipping_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS tax_settings JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS customer_settings JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS tax NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS tax_included BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS duties NUMERIC(14,2) NOT NULL DEFAULT 0;
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS customer_id UUID;

CREATE TABLE IF NOT EXISTS store_customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL CHECK (char_length(email) <= 254),
  name TEXT CHECK (name IS NULL OR char_length(name) <= 120),
  phone TEXT CHECK (phone IS NULL OR char_length(phone) <= 40),
  address JSONB NOT NULL DEFAULT '{}'::jsonb,
  accepts_marketing BOOLEAN NOT NULL DEFAULT FALSE,
  disabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_login_at TIMESTAMPTZ,
  UNIQUE (account_id, email)
);
ALTER TABLE store_customers ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS store_customers_select ON store_customers;
CREATE POLICY store_customers_select ON store_customers FOR SELECT USING (public.is_account_member(account_id));
DROP POLICY IF EXISTS store_customers_write ON store_customers;
CREATE POLICY store_customers_write ON store_customers FOR ALL USING (public.is_account_member(account_id, 'admin')) WITH CHECK (public.is_account_member(account_id, 'admin'));

-- One-time sign-in codes (hashed), 10 minutes, a few tries each.
CREATE TABLE IF NOT EXISTS store_login_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  tries SMALLINT NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_store_login_codes ON store_login_codes(account_id, email, created_at DESC);
ALTER TABLE store_login_codes ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS store_login_codes_select ON store_login_codes;
CREATE POLICY store_login_codes_select ON store_login_codes FOR SELECT USING (public.is_account_member(account_id, 'admin'));

-- Store customers are business data too: keep the data check in step.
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
    UNION ALL SELECT 1 FROM cart_recoveries WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_pages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM buyer_agent_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_verifier_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_sender_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_campaigns WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_campaign_recipients WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM email_suppressions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_posts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_comments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_threads WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ad_accounts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ad_campaigns WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_linkedin WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_pinterest WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_google WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_tiktok WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM social_youtube WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_payments WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_domains WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_discounts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM domain_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM mail_accounts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM mail_messages WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM mail_agents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM mail_drafts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_customers WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM store_login_codes WHERE account_id = v_old_account_id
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
