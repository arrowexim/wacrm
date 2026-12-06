-- ============================================================
-- 069: enquiry emails → Leads.
--
-- A lead feed of kind 'email' reads the owner's mailbox (IMAP, app
-- password stored encrypted) for enquiry emails from marketplaces that
-- have no API for this seller (Alibaba, Global Sources, ExportersIndia,
-- IndiaMART). settings holds the mail server and the last message read.
-- Leads gain the sources Global Sources and ExportersIndia.
-- No new tables, so redeem_invitation is unchanged.
-- ============================================================

ALTER TABLE lead_feeds DROP CONSTRAINT IF EXISTS lead_feeds_kind_check;
ALTER TABLE lead_feeds ADD CONSTRAINT lead_feeds_kind_check CHECK (kind IN ('indiamart', 'tradeindia', 'email'));
ALTER TABLE lead_feeds ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE leads DROP CONSTRAINT IF EXISTS leads_source_check;
ALTER TABLE leads ADD CONSTRAINT leads_source_check CHECK (source IN (
  'whatsapp', 'alibaba', 'indiamart', 'tradeindia', 'globalsources', 'exportersindia', 'website', 'instagram',
  'facebook', 'ads', 'referral', 'marketplace', 'email', 'other'));
