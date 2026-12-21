-- 119: ARROW EXIM's built-in hair catalogue belongs to ARROW EXIM only.
--
-- The code carries ARROW EXIM's own price list, product photos, sample kit,
-- shipping terms ($59 DHL / FedEx, 3-4 days), WhatsApp-bot sales rules and
-- PayPal invoicing account. Until now every workspace saw and used them.
-- accounts.hair_catalog switches all of that on for one account; every
-- other business only gets its own products, photos and settings.
--
-- Only the server can set it: signed-in users cannot turn it on, even as
-- owners, because it would also invoice through ARROW EXIM's PayPal.

ALTER TABLE accounts ADD COLUMN IF NOT EXISTS hair_catalog BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE FUNCTION public.enforce_hair_catalog_column()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  IF current_user = 'authenticated'
     AND ((TG_OP = 'INSERT' AND NEW.hair_catalog) OR (TG_OP = 'UPDATE' AND NEW.hair_catalog IS DISTINCT FROM OLD.hair_catalog))
  THEN
    RAISE EXCEPTION 'hair_catalog can only be changed by the platform' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN NEW;
END;
$$;
ALTER FUNCTION public.enforce_hair_catalog_column() OWNER TO postgres;
DROP TRIGGER IF EXISTS enforce_hair_catalog_column ON public.accounts;
CREATE TRIGGER enforce_hair_catalog_column
  BEFORE INSERT OR UPDATE ON public.accounts
  FOR EACH ROW EXECUTE FUNCTION public.enforce_hair_catalog_column();

-- ARROW EXIM: the workspace owned by sales@arrowexim.com.
UPDATE accounts SET hair_catalog = TRUE
WHERE owner_user_id IN (SELECT id FROM auth.users WHERE lower(email) = 'sales@arrowexim.com');

-- Export & quotes is ARROW EXIM's own desk: it stays in ARROW EXIM's menu
-- and is off by default everywhere else (a business can still turn it on).
UPDATE accounts
SET menu_prefs = jsonb_set(menu_prefs, '{shown}', COALESCE(menu_prefs->'shown', '[]'::jsonb) || '["export"]'::jsonb)
WHERE hair_catalog AND NOT (COALESCE(menu_prefs->'shown', '[]'::jsonb) ? 'export');

SELECT name, hair_catalog FROM accounts WHERE hair_catalog;
