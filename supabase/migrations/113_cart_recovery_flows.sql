-- ============================================================
-- 113: Advanced abandoned-cart recovery.
-- * A recovery flow of up to 4 timed steps (WhatsApp template or email,
--   optional discount code) instead of one reminder.
-- * Website checkouts (OrchidBird store, PayPal not finished) join the
--   connected-store (Wix) carts in one list.
-- * Each cart keeps its buyer, items, link, step and a timeline, so the
--   Abandoned carts page can show value at risk and recovered revenue.
-- ============================================================

ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS cart_steps JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS cart_min_total NUMERIC(12,2) NOT NULL DEFAULT 0;
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS cart_website BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE cart_recoveries ALTER COLUMN channel_id DROP NOT NULL;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS source TEXT NOT NULL DEFAULT 'channel';
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS buyer_name TEXT;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS email TEXT;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS phone TEXT;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS lines JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS checkout_url TEXT;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS cart_at TIMESTAMPTZ;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS step SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS next_at TIMESTAMPTZ;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS last_sent_at TIMESTAMPTZ;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS recovered_at TIMESTAMPTZ;
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS recovered_total NUMERIC(12,2);
ALTER TABLE cart_recoveries ADD COLUMN IF NOT EXISTS events JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE cart_recoveries DROP CONSTRAINT IF EXISTS cart_recoveries_status_check;
ALTER TABLE cart_recoveries ADD CONSTRAINT cart_recoveries_status_check
  CHECK (status IN ('new', 'open', 'reminded', 'no_contact', 'recovered', 'failed', 'stopped', 'lost'));

-- Website carts have no sales channel: one row per account and checkout.
CREATE UNIQUE INDEX IF NOT EXISTS uq_cart_recoveries_site ON cart_recoveries(account_id, external_id) WHERE channel_id IS NULL;
CREATE INDEX IF NOT EXISTS idx_cart_recoveries_due ON cart_recoveries(next_at) WHERE next_at IS NOT NULL;
