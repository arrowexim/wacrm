-- 107: OrchidBird plans and billing. Businesses that sign up get a 14-day
-- trial, then pick a plan and pay by PayPal subscription. Prices are set
-- by the platform owner in Settings → Plan & billing.
--
-- platform_plans   the plans on sale (platform-wide, not per account)
-- account_billing  each account's plan and subscription status

CREATE TABLE IF NOT EXISTS platform_plans (
  key TEXT PRIMARY KEY CHECK (key ~ '^[a-z0-9_]{2,30}$'),
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 60),
  blurb TEXT CHECK (blurb IS NULL OR char_length(blurb) <= 300),
  features JSONB NOT NULL DEFAULT '[]'::jsonb,
  price_usd NUMERIC(10,2) CHECK (price_usd IS NULL OR price_usd > 0),
  paypal_plan_id TEXT,
  paypal_plan_price NUMERIC(10,2),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  sort INTEGER NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
ALTER TABLE platform_plans ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_plans_select ON platform_plans;
CREATE POLICY platform_plans_select ON platform_plans FOR SELECT TO authenticated USING (TRUE);

INSERT INTO platform_plans (key, name, blurb, features, sort) VALUES
  ('starter', 'Starter', 'One business getting started on WhatsApp.', '["WhatsApp inbox and AI sales bot","Online store with themes","Invoices and quotes","2 team members"]'::jsonb, 1),
  ('growth', 'Growth', 'Selling every day across channels.', '["Everything in Starter","Website checkout and custom domain","Marketplace sync and stock","AI agents and follow-ups","5 team members"]'::jsonb, 2),
  ('pro', 'Pro', 'Bigger teams and many channels.', '["Everything in Growth","Email campaigns and ads","Unlimited team members","Priority help"]'::jsonb, 3)
ON CONFLICT (key) DO NOTHING;

CREATE TABLE IF NOT EXISTS account_billing (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  plan TEXT REFERENCES platform_plans(key) ON DELETE SET NULL,
  status TEXT NOT NULL DEFAULT 'trialing' CHECK (status IN ('trialing', 'active', 'past_due', 'cancelled', 'comped')),
  trial_ends_at TIMESTAMPTZ,
  paypal_subscription_id TEXT,
  pending_plan TEXT,
  current_period_end TIMESTAMPTZ,
  synced_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_account_billing_sub ON account_billing(paypal_subscription_id) WHERE paypal_subscription_id IS NOT NULL;
ALTER TABLE account_billing ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS account_billing_select ON account_billing;
CREATE POLICY account_billing_select ON account_billing FOR SELECT USING (is_account_member(account_id));

-- Accounts that already exist keep everything free.
INSERT INTO account_billing (account_id, status)
SELECT id, 'comped' FROM accounts
ON CONFLICT (account_id) DO NOTHING;

-- New accounts start a 14-day trial.
CREATE OR REPLACE FUNCTION public.start_account_trial()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO account_billing (account_id, status, trial_ends_at)
  VALUES (NEW.id, 'trialing', NOW() + INTERVAL '14 days')
  ON CONFLICT (account_id) DO NOTHING;
  RETURN NEW;
END;
$$;
DROP TRIGGER IF EXISTS trg_account_trial ON accounts;
CREATE TRIGGER trg_account_trial AFTER INSERT ON accounts FOR EACH ROW EXECUTE FUNCTION public.start_account_trial();
