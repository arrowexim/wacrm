-- 118: More ways to pay on the website, and clean defaults for new stores.
--
-- Payment methods besides PayPal:
--   stripe    cards, Apple Pay, Google Pay (Stripe Checkout)
--   razorpay  UPI, cards, net banking, wallets (Razorpay Payment Links)
--   cod       cash on delivery
--   manual    bank or UPI transfer, with the merchant's own instructions
-- Secrets are encrypted by the app (AES-256-GCM) and never returned.
--
-- Cash-on-delivery and transfer orders wait as 'awaiting_payment' until the
-- merchant marks them paid, so the 3-day sweep of unfinished online payments
-- (status 'pending') never cancels them.
--
-- New stores no longer start with ARROW EXIM's own terms ($59 express, 7%
-- payment fee, 3-15% bulk discount). Existing stores keep exactly what they
-- had: their current settings, or the old defaults written out in full.

ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS paypal_on BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS stripe_on BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS stripe_secret_enc TEXT;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS razorpay_on BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS razorpay_key_id TEXT CHECK (razorpay_key_id IS NULL OR char_length(razorpay_key_id) <= 100);
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS razorpay_secret_enc TEXT;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS cod_on BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS cod_note TEXT CHECK (cod_note IS NULL OR char_length(cod_note) <= 500);
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS manual_on BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS manual_title TEXT CHECK (manual_title IS NULL OR char_length(manual_title) <= 80);
ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS manual_details TEXT CHECK (manual_details IS NULL OR char_length(manual_details) <= 1000);

ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_provider_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_provider_check CHECK (provider IN ('paypal', 'stripe', 'razorpay', 'cod', 'manual'));
ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_status_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_status_check CHECK (status IN ('pending', 'awaiting_payment', 'paid', 'cancelled', 'failed', 'refunded'));
-- What the provider charged, in its own currency (Razorpay may charge INR).
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS charged_currency TEXT CHECK (charged_currency IS NULL OR char_length(charged_currency) = 3);
ALTER TABLE store_orders ADD COLUMN IF NOT EXISTS charged_amount NUMERIC(14,2);

-- Keep every existing store on what it charges today.
UPDATE store_payments
SET shipping_settings = COALESCE(
      shipping_settings,
      '{"zones":[{"id":"world","name":"Worldwide","countries":["*"],"rates":[{"id":"express","name":"Express (DHL / FedEx)","kind":"flat","price":59,"per_kg":0,"min_subtotal":null,"max_subtotal":null,"free_over":null,"days":"5-7 days"}]}],"processing":"3-4 working days","fee_pct":7,"fee_label":"Payment fee"}'::jsonb
    ) || '{"volume_discounts":true}'::jsonb
WHERE NOT (COALESCE(shipping_settings, '{}'::jsonb) ? 'volume_discounts');
