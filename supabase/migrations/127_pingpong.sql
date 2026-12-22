-- 127: PingPong Checkout as a way to pay at website checkout.
ALTER TABLE store_orders DROP CONSTRAINT IF EXISTS store_orders_provider_check;
ALTER TABLE store_orders ADD CONSTRAINT store_orders_provider_check
  CHECK (provider IN ('paypal', 'stripe', 'razorpay', 'cod', 'manual', 'airwallex', 'checkoutcom', 'adyen', 'square', 'payglocal', 'pingpong', 'mollie', 'cashfree', 'flutterwave', 'paystack', 'whatsapp'));

SELECT 'pingpong ready' AS done;
