-- ============================================================
-- 064: universal products & stock, for any business.
--
-- products          what a business sells (any industry)
-- product_variants  its options: one row per size / colour / length,
--                   or a single "Default" row; holds qty and avg cost
-- inventory_moves   every stock change, with reason and unit cost
--
-- apply_inventory_move() changes stock atomically: additions update the
-- weighted-average cost, removals return the current average cost (used
-- for profit). Stock may go negative (sold before production recorded).
-- external_key lets an integration (the hair export desk, a store sync)
-- find its own product / variant again.
-- ============================================================

CREATE TABLE IF NOT EXISTS products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  name TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 200),
  sku TEXT,
  category TEXT,
  description TEXT,
  image_url TEXT,
  unit TEXT NOT NULL DEFAULT 'piece',
  option_name TEXT,
  price NUMERIC(14,2) CHECK (price IS NULL OR price >= 0),
  price_currency TEXT NOT NULL DEFAULT 'USD',
  cost_currency TEXT NOT NULL DEFAULT 'INR',
  active BOOLEAN NOT NULL DEFAULT TRUE,
  external_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_products_account ON products(account_id, name);
CREATE UNIQUE INDEX IF NOT EXISTS uq_products_external ON products(account_id, external_key) WHERE external_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS product_variants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product_id UUID NOT NULL REFERENCES products(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'Default' CHECK (char_length(name) BETWEEN 1 AND 120),
  sku TEXT,
  price NUMERIC(14,2) CHECK (price IS NULL OR price >= 0),
  qty NUMERIC(14,3) NOT NULL DEFAULT 0,
  avg_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  low_stock_at NUMERIC(14,3) NOT NULL DEFAULT 0,
  position INTEGER NOT NULL DEFAULT 0,
  external_key TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_id, name)
);
CREATE INDEX IF NOT EXISTS idx_variants_product ON product_variants(product_id, position);
CREATE INDEX IF NOT EXISTS idx_variants_account ON product_variants(account_id);
CREATE UNIQUE INDEX IF NOT EXISTS uq_variants_external ON product_variants(account_id, external_key) WHERE external_key IS NOT NULL;

CREATE TABLE IF NOT EXISTS inventory_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  variant_id UUID NOT NULL REFERENCES product_variants(id) ON DELETE CASCADE,
  qty_change NUMERIC(14,3) NOT NULL,
  unit_cost NUMERIC(14,2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL CHECK (reason IN ('purchase', 'produce', 'sale', 'adjust', 'return', 'count')),
  note TEXT,
  lot_id UUID REFERENCES raw_lots(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES quotations(id) ON DELETE SET NULL,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_inventory_moves_variant ON inventory_moves(variant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_inventory_moves_account ON inventory_moves(account_id, created_at DESC);

ALTER TABLE products ENABLE ROW LEVEL SECURITY;
ALTER TABLE product_variants ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory_moves ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS products_select ON products;
CREATE POLICY products_select ON products FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS product_variants_select ON product_variants;
CREATE POLICY product_variants_select ON product_variants FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS inventory_moves_select ON inventory_moves;
CREATE POLICY inventory_moves_select ON inventory_moves FOR SELECT USING (is_account_member(account_id));
-- Writes go through the API (service role) after a role check.

CREATE OR REPLACE FUNCTION apply_inventory_move(
  p_account_id UUID,
  p_variant_id UUID,
  p_qty_change NUMERIC,
  p_unit_cost NUMERIC,
  p_reason TEXT,
  p_note TEXT DEFAULT NULL,
  p_lot_id UUID DEFAULT NULL,
  p_quotation_id UUID DEFAULT NULL,
  p_user_id UUID DEFAULT NULL
) RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur product_variants%ROWTYPE;
  used_cost NUMERIC;
  new_qty NUMERIC;
BEGIN
  SELECT * INTO cur FROM product_variants
  WHERE id = p_variant_id AND account_id = p_account_id
  FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'variant not found for this account';
  END IF;

  new_qty := cur.qty + p_qty_change;
  IF p_qty_change > 0 THEN
    used_cost := GREATEST(COALESCE(p_unit_cost, 0), 0);
    UPDATE product_variants SET
      qty = new_qty,
      avg_cost = CASE
        WHEN cur.qty <= 0 THEN used_cost
        ELSE ROUND((cur.qty * cur.avg_cost + p_qty_change * used_cost) / new_qty, 2)
      END,
      updated_at = NOW()
    WHERE id = cur.id;
  ELSE
    used_cost := cur.avg_cost;
    UPDATE product_variants SET qty = new_qty, updated_at = NOW() WHERE id = cur.id;
  END IF;

  INSERT INTO inventory_moves (account_id, variant_id, qty_change, unit_cost, reason, note, lot_id, quotation_id, user_id)
  VALUES (p_account_id, p_variant_id, p_qty_change, used_cost, p_reason, p_note, p_lot_id, p_quotation_id, p_user_id);

  RETURN used_cost;
END;
$$;

REVOKE ALL ON FUNCTION apply_inventory_move(UUID, UUID, NUMERIC, NUMERIC, TEXT, TEXT, UUID, UUID, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION apply_inventory_move(UUID, UUID, NUMERIC, NUMERIC, TEXT, TEXT, UUID, UUID, UUID) TO service_role;

-- redeem_invitation (as 062) also guards the new inventory tables.
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM raw_lots WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM production_batches WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_items WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_moves WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quotations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM products WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM product_variants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM inventory_moves WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;


REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
