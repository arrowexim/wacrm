-- 120: more ways to pay on the website store (Airwallex, Checkout.com,
-- Adyen, Square, Mollie, Cashfree, Flutterwave, Paystack). Each gateway's settings live in one JSON column:
--   gateways = { "<id>": { "on": bool, "key_id": text, "secret_enc": text, "currency": "USD", "extra": text, "env": "live"|"test" } }
-- Secrets are encrypted by the app before they are saved.

ALTER TABLE store_payments ADD COLUMN IF NOT EXISTS gateways JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_provider_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_provider_check
  CHECK (provider IN ('paypal', 'stripe', 'razorpay', 'cod', 'manual', 'airwallex', 'checkoutcom', 'adyen', 'square', 'mollie', 'cashfree', 'flutterwave', 'paystack'));

SELECT 'store_payments.gateways' AS added, count(*) AS stores FROM store_payments;
