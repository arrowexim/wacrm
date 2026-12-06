-- ============================================================
-- 061: Export CRM — raw lots, finished stock, quotations / orders,
-- daily INR/USD rate.
--
--   raw_lots      a purchased raw-hair lot (e.g. 100 kg) with its INR
--                 cost and the processing cost per finished piece.
--   stock_items   finished pieces on hand by product + length, with a
--                 weighted-average INR cost per piece.
--   stock_moves   every stock change (production, sale, adjustment).
--   quotations    USD quotes; a paid quote is an order (profit stored).
--   fx_rates      INR per USD by day (fetched live, cached).
--
-- Account-scoped like quick_replies (035): members read, agent+ write.
-- Stock changes go through apply_stock_move() (service role only) so
-- concurrent sales can never double-spend stock.
-- ============================================================

CREATE TABLE IF NOT EXISTS raw_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  code TEXT NOT NULL,
  purchased_on DATE NOT NULL DEFAULT CURRENT_DATE,
  supplier TEXT,
  -- Raw hair is bought by length grade: 10-18", 18-28" or 28-30".
  grade TEXT NOT NULL DEFAULT '18-28' CHECK (grade IN ('10-18', '18-28', '28-30')),
  weight_kg NUMERIC(10,3) NOT NULL CHECK (weight_kg > 0),
  cost_inr NUMERIC(14,2) NOT NULL CHECK (cost_inr >= 0),
  processing_inr_per_piece NUMERIC(12,2) NOT NULL DEFAULT 0 CHECK (processing_inr_per_piece >= 0),
  used_kg NUMERIC(10,3) NOT NULL DEFAULT 0,
  output_kg NUMERIC(10,3) NOT NULL DEFAULT 0,
  pieces_made INTEGER NOT NULL DEFAULT 0,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_raw_lots_account ON raw_lots(account_id, purchased_on DESC);

-- One production run: raw kg in, finished pieces out, wastage = the rest.
CREATE TABLE IF NOT EXISTS production_batches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  lot_id UUID NOT NULL REFERENCES raw_lots(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  raw_kg NUMERIC(10,3) NOT NULL CHECK (raw_kg > 0),
  pieces INTEGER NOT NULL,
  output_kg NUMERIC(10,3) NOT NULL,
  wastage_kg NUMERIC(10,3) NOT NULL,
  yield_pct NUMERIC(6,2) NOT NULL,
  cost_inr NUMERIC(14,2) NOT NULL,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_production_batches_lot ON production_batches(lot_id, created_at DESC);

CREATE TABLE IF NOT EXISTS stock_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  length INTEGER NOT NULL CHECK (length BETWEEN 6 AND 40),
  qty INTEGER NOT NULL DEFAULT 0,
  avg_cost_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, product, length)
);

CREATE TABLE IF NOT EXISTS quotations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  conversation_id UUID REFERENCES conversations(id) ON DELETE SET NULL,
  source TEXT NOT NULL DEFAULT 'manual' CHECK (source IN ('manual', 'bot')),
  status TEXT NOT NULL DEFAULT 'sent' CHECK (status IN ('draft', 'sent', 'paid', 'cancelled')),
  items JSONB NOT NULL,
  shipping TEXT NOT NULL CHECK (shipping IN ('standard', 'express')),
  quote JSONB NOT NULL,
  total_usd NUMERIC(12,2) NOT NULL,
  goods_usd NUMERIC(12,2) NOT NULL,
  payment_provider TEXT CHECK (payment_provider IN ('paypal', 'wix')),
  payment_ref TEXT,
  payment_url TEXT,
  paid_at TIMESTAMPTZ,
  fx_inr_per_usd NUMERIC(10,4),
  revenue_inr NUMERIC(14,2),
  cost_inr NUMERIC(14,2),
  profit_inr NUMERIC(14,2),
  stock_deducted BOOLEAN NOT NULL DEFAULT FALSE,
  stock_short JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quotations_account ON quotations(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_quotations_open ON quotations(account_id, status) WHERE status = 'sent';

CREATE TABLE IF NOT EXISTS stock_moves (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  product TEXT NOT NULL,
  length INTEGER NOT NULL,
  qty_change INTEGER NOT NULL,
  unit_cost_inr NUMERIC(12,2) NOT NULL DEFAULT 0,
  reason TEXT NOT NULL CHECK (reason IN ('produce', 'sale', 'adjust')),
  lot_id UUID REFERENCES raw_lots(id) ON DELETE SET NULL,
  quotation_id UUID REFERENCES quotations(id) ON DELETE SET NULL,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_stock_moves_account ON stock_moves(account_id, created_at DESC);

CREATE TABLE IF NOT EXISTS fx_rates (
  day DATE PRIMARY KEY,
  inr_per_usd NUMERIC(10,4) NOT NULL CHECK (inr_per_usd > 0),
  source TEXT NOT NULL,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ---------------- RLS ----------------
ALTER TABLE raw_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE stock_moves ENABLE ROW LEVEL SECURITY;
ALTER TABLE quotations ENABLE ROW LEVEL SECURITY;
ALTER TABLE fx_rates ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['raw_lots', 'stock_items', 'stock_moves', 'quotations'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS %1$s_select ON %1$s', t);
    EXECUTE format('CREATE POLICY %1$s_select ON %1$s FOR SELECT USING (is_account_member(account_id))', t);
  END LOOP;
END $$;

-- Lots can be created/edited by agents directly. Stock, moves and
-- quotations are written only by the server (service role) so totals,
-- stock and profit always come from the shared pricing/costing code.
DROP POLICY IF EXISTS raw_lots_insert ON raw_lots;
DROP POLICY IF EXISTS raw_lots_update ON raw_lots;
DROP POLICY IF EXISTS raw_lots_delete ON raw_lots;
CREATE POLICY raw_lots_insert ON raw_lots FOR INSERT WITH CHECK (is_account_member(account_id, 'agent'));
CREATE POLICY raw_lots_update ON raw_lots FOR UPDATE USING (is_account_member(account_id, 'agent'));
CREATE POLICY raw_lots_delete ON raw_lots FOR DELETE USING (is_account_member(account_id, 'admin'));

DROP POLICY IF EXISTS fx_rates_select ON fx_rates;
CREATE POLICY fx_rates_select ON fx_rates FOR SELECT TO authenticated USING (true);

DROP TRIGGER IF EXISTS set_updated_at ON raw_lots;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON raw_lots
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();
DROP TRIGGER IF EXISTS set_updated_at ON quotations;
CREATE TRIGGER set_updated_at BEFORE UPDATE ON quotations
  FOR EACH ROW EXECUTE FUNCTION update_updated_at_column();

-- ---------------- apply_stock_move ----------------
-- Adds (qty_change > 0, weighted-average cost) or removes stock and logs
-- the move. Returns the average INR cost per piece used for the move.
-- Removing more than is on hand is allowed (stock goes negative) so a
-- paid order is never blocked; the shortfall is visible on the Stock tab.
CREATE OR REPLACE FUNCTION apply_stock_move(
  p_account_id UUID,
  p_product TEXT,
  p_length INTEGER,
  p_qty_change INTEGER,
  p_unit_cost_inr NUMERIC,
  p_reason TEXT,
  p_lot_id UUID DEFAULT NULL,
  p_quotation_id UUID DEFAULT NULL,
  p_note TEXT DEFAULT NULL
) RETURNS NUMERIC
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cur stock_items%ROWTYPE;
  used_cost NUMERIC;
  new_qty INTEGER;
BEGIN
  INSERT INTO stock_items (account_id, product, length, qty, avg_cost_inr)
  VALUES (p_account_id, p_product, p_length, 0, 0)
  ON CONFLICT (account_id, product, length) DO NOTHING;

  SELECT * INTO cur FROM stock_items
  WHERE account_id = p_account_id AND product = p_product AND length = p_length
  FOR UPDATE;

  new_qty := cur.qty + p_qty_change;
  IF p_qty_change > 0 THEN
    used_cost := COALESCE(p_unit_cost_inr, 0);
    UPDATE stock_items SET
      qty = new_qty,
      avg_cost_inr = CASE
        WHEN cur.qty <= 0 THEN used_cost
        ELSE ROUND((cur.qty * cur.avg_cost_inr + p_qty_change * used_cost) / new_qty, 2)
      END,
      updated_at = NOW()
    WHERE id = cur.id;
  ELSE
    used_cost := cur.avg_cost_inr;
    UPDATE stock_items SET qty = new_qty, updated_at = NOW() WHERE id = cur.id;
  END IF;

  INSERT INTO stock_moves (account_id, product, length, qty_change, unit_cost_inr, reason, lot_id, quotation_id, note)
  VALUES (p_account_id, p_product, p_length, p_qty_change, used_cost, p_reason, p_lot_id, p_quotation_id, p_note);

  RETURN used_cost;
END;
$$;

REVOKE ALL ON FUNCTION apply_stock_move(UUID, TEXT, INTEGER, INTEGER, NUMERIC, TEXT, UUID, UUID, TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION apply_stock_move(UUID, TEXT, INTEGER, INTEGER, NUMERIC, TEXT, UUID, UUID, TEXT) TO service_role;

ALTER TABLE production_batches ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS production_batches_select ON production_batches;
CREATE POLICY production_batches_select ON production_batches FOR SELECT
  USING (is_account_member(account_id));
