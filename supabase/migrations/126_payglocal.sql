-- 126: PayGlocal as a way to pay at website checkout.
-- Its keys live in store_payment_settings.gateways like the other gateways;
-- only the list of order providers needs the new name.

ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_provider_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_provider_check
  CHECK (provider IN ('paypal', 'stripe', 'razorpay', 'cod', 'manual', 'airwallex', 'checkoutcom', 'adyen', 'square', 'payglocal', 'mollie', 'cashfree', 'flutterwave', 'paystack', 'whatsapp'));

SELECT 'payglocal ready' AS done;
