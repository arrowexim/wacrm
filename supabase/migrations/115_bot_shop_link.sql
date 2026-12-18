-- 115: The shop link the WhatsApp AI bot sends buyers (e.g. https://arrowexim.com).
-- When set, the bot sends it instead of the get-a-quote order form link.
ALTER TABLE lead_capture ADD COLUMN IF NOT EXISTS shop_url TEXT;
ALTER TABLE lead_capture DROP CONSTRAINT IF EXISTS lead_capture_shop_url_check;
ALTER TABLE lead_capture ADD CONSTRAINT lead_capture_shop_url_check
  CHECK (shop_url IS NULL OR (shop_url ~ '^https://' AND char_length(shop_url) <= 300));
