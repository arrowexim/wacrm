-- ============================================================
-- 091_email_campaigns.sql — bulk email campaigns (Amazon SES)
-- (renumbered from 089: two migrations shared that number)
--   email_sender_configs     one per account: the account's own SES keys
--                            (secret AES-256-GCM-encrypted, never returned),
--                            from address, reply-to, footer address.
--   email_campaigns          a campaign: content, audience, status, counts.
--   email_campaign_recipients one row per contact per campaign, snapshotted
--                            when the campaign starts; the send queue.
--   email_suppressions       addresses never to email again for the
--                            account: unsubscribes, hard bounces,
--                            spam complaints, manual blocks.
--
-- Sending runs server-side (service role) from the cron route and from
-- the campaign page's "send now" loop; both claim queued rows with a
-- lease so two runners never send the same email twice.
--
-- Idempotent — safe to run multiple times.
-- ============================================================

CREATE TABLE IF NOT EXISTS email_sender_configs (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL UNIQUE REFERENCES accounts(id) ON DELETE CASCADE,
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  provider        text NOT NULL DEFAULT 'ses' CHECK (provider IN ('ses')),
  region          text NOT NULL DEFAULT 'us-east-1',
  access_key_id   text NOT NULL,
  secret_key      text NOT NULL,              -- AES-256-GCM-encrypted
  from_email      text NOT NULL,
  from_name       text NOT NULL DEFAULT '',
  reply_to        text,
  footer_address  text NOT NULL DEFAULT '',   -- postal address shown in every email (CAN-SPAM)
  configuration_set text,                     -- optional SES configuration set (event publishing)
  max_per_second  integer NOT NULL DEFAULT 10 CHECK (max_per_second BETWEEN 1 AND 200),
  is_active       boolean NOT NULL DEFAULT true,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS email_campaigns (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id      uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  created_by      uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  name            text NOT NULL,
  subject         text NOT NULL DEFAULT '',
  preheader       text NOT NULL DEFAULT '',
  html            text NOT NULL DEFAULT '',
  -- { tag_ids: uuid[], statuses: text[], include_unchecked: bool }
  audience        jsonb NOT NULL DEFAULT '{"tag_ids":[],"statuses":["valid"],"include_unchecked":false}'::jsonb,
  status          text NOT NULL DEFAULT 'draft'
                    CHECK (status IN ('draft', 'sending', 'paused', 'sent', 'cancelled')),
  track_opens     boolean NOT NULL DEFAULT true,
  track_clicks    boolean NOT NULL DEFAULT true,
  total           integer NOT NULL DEFAULT 0,
  sent_count      integer NOT NULL DEFAULT 0,
  failed_count    integer NOT NULL DEFAULT 0,
  bounce_count    integer NOT NULL DEFAULT 0,
  complaint_count integer NOT NULL DEFAULT 0,
  open_count      integer NOT NULL DEFAULT 0,
  click_count     integer NOT NULL DEFAULT 0,
  unsubscribe_count integer NOT NULL DEFAULT 0,
  started_at      timestamptz,
  finished_at     timestamptz,
  last_error      text,
  created_at      timestamptz NOT NULL DEFAULT now(),
  updated_at      timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_email_campaigns_account ON email_campaigns (account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_campaigns_sending ON email_campaigns (status) WHERE status = 'sending';

CREATE TABLE IF NOT EXISTS email_campaign_recipients (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id   uuid NOT NULL REFERENCES email_campaigns(id) ON DELETE CASCADE,
  account_id    uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  contact_id    uuid REFERENCES contacts(id) ON DELETE SET NULL,
  email         text NOT NULL,
  name          text,
  company       text,
  status        text NOT NULL DEFAULT 'queued'
                  CHECK (status IN ('queued', 'sending', 'sent', 'failed', 'bounced', 'complained', 'skipped')),
  claimed_at    timestamptz,
  message_id    text,
  error         text,
  sent_at       timestamptz,
  opened_at     timestamptz,
  clicked_at    timestamptz,
  unsubscribed_at timestamptz,
  UNIQUE (campaign_id, email)
);
CREATE INDEX IF NOT EXISTS idx_ecr_queue ON email_campaign_recipients (campaign_id, status);
CREATE INDEX IF NOT EXISTS idx_ecr_message ON email_campaign_recipients (message_id) WHERE message_id IS NOT NULL;

CREATE TABLE IF NOT EXISTS email_suppressions (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id  uuid NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  email       text NOT NULL,
  reason      text NOT NULL CHECK (reason IN ('unsubscribe', 'bounce', 'complaint', 'manual')),
  campaign_id uuid REFERENCES email_campaigns(id) ON DELETE SET NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  UNIQUE (account_id, email)
);

-- ---------- RLS ----------
ALTER TABLE email_sender_configs ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_campaign_recipients ENABLE ROW LEVEL SECURITY;
ALTER TABLE email_suppressions ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS esc_select ON email_sender_configs;
CREATE POLICY esc_select ON email_sender_configs FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS esc_write ON email_sender_configs;
CREATE POLICY esc_write ON email_sender_configs FOR ALL
  USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ec_select ON email_campaigns;
CREATE POLICY ec_select ON email_campaigns FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS ec_write ON email_campaigns;
CREATE POLICY ec_write ON email_campaigns FOR ALL
  USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS ecr_select ON email_campaign_recipients;
CREATE POLICY ecr_select ON email_campaign_recipients FOR SELECT USING (is_account_member(account_id));

DROP POLICY IF EXISTS es_select ON email_suppressions;
CREATE POLICY es_select ON email_suppressions FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS es_write ON email_suppressions;
CREATE POLICY es_write ON email_suppressions FOR ALL
  USING (is_account_member(account_id, 'admin')) WITH CHECK (is_account_member(account_id, 'admin'));

-- ---------- updated_at ----------
CREATE OR REPLACE FUNCTION public.email_touch_updated_at()
RETURNS TRIGGER AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS email_sender_configs_touch ON email_sender_configs;
CREATE TRIGGER email_sender_configs_touch BEFORE UPDATE ON email_sender_configs
  FOR EACH ROW EXECUTE FUNCTION public.email_touch_updated_at();
DROP TRIGGER IF EXISTS email_campaigns_touch ON email_campaigns;
CREATE TRIGGER email_campaigns_touch BEFORE UPDATE ON email_campaigns
  FOR EACH ROW EXECUTE FUNCTION public.email_touch_updated_at();

-- ---------- atomic queue claim ----------
-- Claims up to `n` queued recipients of a sending campaign (or rows whose
-- lease expired after 10 minutes), marks them 'sending' and returns them.
-- SKIP LOCKED lets the cron run and an open campaign page send in parallel
-- without ever taking the same row.
CREATE OR REPLACE FUNCTION public.claim_email_recipients(p_campaign uuid, n integer)
RETURNS SETOF email_campaign_recipients
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  RETURN QUERY
  UPDATE email_campaign_recipients r
     SET status = 'sending', claimed_at = now()
   WHERE r.id IN (
     SELECT id FROM email_campaign_recipients
      WHERE campaign_id = p_campaign
        AND (status = 'queued' OR (status = 'sending' AND claimed_at < now() - interval '10 minutes'))
      ORDER BY id
      LIMIT n
      FOR UPDATE SKIP LOCKED)
  RETURNING r.*;
END;
$$;
REVOKE ALL ON FUNCTION public.claim_email_recipients(uuid, integer) FROM PUBLIC, anon, authenticated;

-- Recount a campaign's numbers from its recipient rows.
CREATE OR REPLACE FUNCTION public.refresh_email_campaign_counts(p_campaign uuid)
RETURNS void LANGUAGE sql SECURITY DEFINER SET search_path = public AS $$
  UPDATE email_campaigns c SET
    total           = s.total,
    sent_count      = s.sent,
    failed_count    = s.failed,
    bounce_count    = s.bounced,
    complaint_count = s.complained,
    open_count      = s.opened,
    click_count     = s.clicked,
    unsubscribe_count = s.unsub
  FROM (
    SELECT count(*) AS total,
      count(*) FILTER (WHERE status IN ('sent', 'bounced', 'complained')) AS sent,
      count(*) FILTER (WHERE status = 'failed') AS failed,
      count(*) FILTER (WHERE status = 'bounced') AS bounced,
      count(*) FILTER (WHERE status = 'complained') AS complained,
      count(*) FILTER (WHERE opened_at IS NOT NULL) AS opened,
      count(*) FILTER (WHERE clicked_at IS NOT NULL) AS clicked,
      count(*) FILTER (WHERE unsubscribed_at IS NOT NULL) AS unsub
    FROM email_campaign_recipients WHERE campaign_id = p_campaign
  ) s
  WHERE c.id = p_campaign;
$$;
REVOKE ALL ON FUNCTION public.refresh_email_campaign_counts(uuid) FROM PUBLIC, anon, authenticated;
