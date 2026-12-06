-- 067: per-store settings for sales channels (e.g. the Shopify location
-- stock is sent to). No new tables, so redeem_invitation is unchanged.
ALTER TABLE sales_channels ADD COLUMN IF NOT EXISTS settings JSONB NOT NULL DEFAULT '{}'::jsonb;
