-- 121: WhatsApp shop. The Meta catalog linked to the WhatsApp number, and
-- orders buyers place from the cart inside WhatsApp.

ALTER TABLE whatsapp_config ADD COLUMN IF NOT EXISTS catalog_id TEXT CHECK (catalog_id IS NULL OR catalog_id ~ '^[0-9]{5,25}$');
ALTER TABLE whatsapp_config ADD COLUMN IF NOT EXISTS catalog_synced_at TIMESTAMPTZ;
ALTER TABLE whatsapp_config ADD COLUMN IF NOT EXISTS catalog_sync_note TEXT CHECK (catalog_sync_note IS NULL OR char_length(catalog_sync_note) <= 1000);

ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_provider_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_provider_check
  CHECK (provider IN ('paypal', 'stripe', 'razorpay', 'cod', 'manual', 'airwallex', 'checkoutcom', 'adyen', 'square', 'mollie', 'cashfree', 'flutterwave', 'paystack', 'whatsapp'));

-- The WhatsApp message an order came from, so a redelivered webhook never makes it twice.
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS source_message_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS uq_store_orders_source_message ON store_orders(account_id, source_message_id) WHERE source_message_id IS NOT NULL;

SELECT 'whatsapp shop ready' AS done;
