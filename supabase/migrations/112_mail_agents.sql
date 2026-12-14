-- 112: Agentic Mail. AI agents that work a connected mailbox: they sort
-- new mail, write replies, and either leave them for review or send them
-- on their own within the rules the business sets.
--
-- mail_agents   an agent on one mailbox: its role, mode and rules
-- mail_drafts   replies waiting for review (and the record of sent ones)
-- mail_messages gains the AI sorting (category, priority, summary)

CREATE TABLE IF NOT EXISTS mail_agents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mail_account_id UUID NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  role TEXT NOT NULL DEFAULT '' CHECK (char_length(role) <= 4000),
  tone TEXT NOT NULL DEFAULT 'friendly' CHECK (tone IN ('friendly', 'formal', 'short', 'warm', 'sales')),
  mode TEXT NOT NULL DEFAULT 'review' CHECK (mode IN ('review', 'auto')),
  from_name TEXT CHECK (from_name IS NULL OR char_length(from_name) <= 120),
  rules JSONB NOT NULL DEFAULT '{}'::jsonb,
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  created_by UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mail_agents_account ON mail_agents(account_id);
CREATE INDEX IF NOT EXISTS idx_mail_agents_box ON mail_agents(mail_account_id) WHERE enabled;
ALTER TABLE mail_agents ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mail_agents_select ON mail_agents;
CREATE POLICY mail_agents_select ON mail_agents FOR SELECT USING (is_account_member(account_id));

CREATE TABLE IF NOT EXISTS mail_drafts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  mail_account_id UUID NOT NULL REFERENCES mail_accounts(id) ON DELETE CASCADE,
  agent_id UUID REFERENCES mail_agents(id) ON DELETE SET NULL,
  reply_to_id UUID REFERENCES mail_messages(id) ON DELETE SET NULL,
  to_addrs TEXT[] NOT NULL DEFAULT '{}',
  cc_addrs TEXT[] NOT NULL DEFAULT '{}',
  subject TEXT NOT NULL DEFAULT '' CHECK (char_length(subject) <= 500),
  body_text TEXT NOT NULL DEFAULT '' CHECK (char_length(body_text) <= 100000),
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'sent', 'discarded', 'failed')),
  reason TEXT CHECK (reason IS NULL OR char_length(reason) <= 500),
  confidence NUMERIC CHECK (confidence IS NULL OR (confidence >= 0 AND confidence <= 1)),
  auto_sent BOOLEAN NOT NULL DEFAULT FALSE,
  sent_message_id UUID REFERENCES mail_messages(id) ON DELETE SET NULL,
  error TEXT,
  decided_by UUID,
  decided_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mail_drafts_queue ON mail_drafts(account_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_mail_drafts_agent_day ON mail_drafts(agent_id, created_at) WHERE auto_sent;
ALTER TABLE mail_drafts ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS mail_drafts_select ON mail_drafts;
CREATE POLICY mail_drafts_select ON mail_drafts FOR SELECT USING (is_account_member(account_id));

ALTER TABLE mail_messages ADD COLUMN IF NOT EXISTS ai_category TEXT CHECK (ai_category IS NULL OR char_length(ai_category) <= 30);
ALTER TABLE mail_messages ADD COLUMN IF NOT EXISTS ai_priority TEXT CHECK (ai_priority IS NULL OR ai_priority IN ('high', 'normal', 'low'));
ALTER TABLE mail_messages ADD COLUMN IF NOT EXISTS ai_summary TEXT CHECK (ai_summary IS NULL OR char_length(ai_summary) <= 600);
ALTER TABLE mail_messages ADD COLUMN IF NOT EXISTS agent_seen BOOLEAN NOT NULL DEFAULT FALSE;
-- Mail already here before agents existed is not worked on.
UPDATE mail_messages SET agent_seen = TRUE WHERE agent_seen = FALSE AND created_at < NOW();
CREATE INDEX IF NOT EXISTS idx_mail_messages_agent_todo ON mail_messages(mail_account_id, sent_at) WHERE agent_seen = FALSE AND direction = 'in';

-- Mail agents and drafts are business data too: keep the data check in step.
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
