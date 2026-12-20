-- Launch prices for the OrchidBird plans (USD per month).
-- Only fills plans that have no price yet, so prices changed later in
-- Settings → Plan & billing are never overwritten.
UPDATE platform_plans SET price_usd = 19, updated_at = NOW() WHERE key = 'starter' AND price_usd IS NULL;
UPDATE platform_plans SET price_usd = 49, updated_at = NOW() WHERE key = 'growth' AND price_usd IS NULL;
UPDATE platform_plans SET price_usd = 99, updated_at = NOW() WHERE key = 'pro' AND price_usd IS NULL;
