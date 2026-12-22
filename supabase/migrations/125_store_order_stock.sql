-- 125: Store orders change the stock.
--
-- When a store order becomes paid, every option in it whose stock is counted
-- goes down by the quantity sold. When a paid order is cancelled or refunded,
-- exactly what it took goes back. Options that were never counted (made to
-- order) are left alone.
--
-- It is a trigger, so the stock changes together with the order's status:
-- both are saved or neither is, whichever part of the app changes the order.
-- Orders paid at the same moment wait for each other on the option's row, and
-- an order can't take its stock twice.
--
-- No new table, so redeem_invitation stays as it is. Orders paid before this
-- migration are not touched. Safe to run more than once.

ALTER TABLE inventory_moves ADD COLUMN IF NOT EXISTS store_order_id UUID REFERENCES store_orders(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS idx_inventory_moves_store_order ON inventory_moves(store_order_id) WHERE store_order_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.store_order_stock()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  r RECORD;
  v_cost NUMERIC;
BEGIN
  IF TG_OP = 'UPDATE' AND NEW.status IS NOT DISTINCT FROM OLD.status THEN
    RETURN NULL;
  END IF;

  IF NEW.status = 'paid' THEN
    -- Already taken and not put back.
    IF COALESCE((SELECT SUM(m.qty_change) FROM inventory_moves m WHERE m.store_order_id = NEW.id), 0) < 0 THEN
      RETURN NULL;
    END IF;
    -- Always in the same order, so two orders never wait for each other in a circle.
    FOR r IN
      SELECT v.id, s.qty
      FROM (
        SELECT lower(l.line->>'variantId') AS variant_id, SUM((l.line->>'qty')::NUMERIC) AS qty
        FROM jsonb_array_elements(CASE WHEN jsonb_typeof(NEW.lines) = 'array' THEN NEW.lines ELSE '[]'::jsonb END) AS l(line)
        WHERE l.line->>'variantId' IS NOT NULL
          AND l.line->>'qty' ~ '^[0-9]+(\.[0-9]+)?$'
        GROUP BY 1
      ) s
      JOIN product_variants v ON v.id::TEXT = s.variant_id AND v.account_id = NEW.account_id
      WHERE s.qty > 0
        AND EXISTS (
          SELECT 1 FROM inventory_moves m
          WHERE m.variant_id = v.id AND m.reason IN ('purchase', 'produce', 'count', 'adjust')
        )
      ORDER BY v.id
    LOOP
      UPDATE product_variants SET qty = qty - r.qty, updated_at = NOW()
      WHERE id = r.id
      RETURNING avg_cost INTO v_cost;
      INSERT INTO inventory_moves (account_id, variant_id, qty_change, unit_cost, reason, note, store_order_id)
      VALUES (NEW.account_id, r.id, -r.qty, COALESCE(v_cost, 0), 'sale', 'Store order ' || NEW.number, NEW.id);
    END LOOP;

  ELSIF NEW.status IN ('cancelled', 'refunded') THEN
    FOR r IN
      SELECT m.variant_id AS id,
             -SUM(m.qty_change) AS qty,
             (array_agg(m.unit_cost ORDER BY m.created_at DESC) FILTER (WHERE m.qty_change < 0))[1] AS cost
      FROM inventory_moves m
      WHERE m.store_order_id = NEW.id AND m.account_id = NEW.account_id
      GROUP BY m.variant_id
      HAVING SUM(m.qty_change) < 0
      ORDER BY m.variant_id
    LOOP
      UPDATE product_variants SET
        qty = qty + r.qty,
        avg_cost = CASE WHEN qty <= 0 THEN r.cost ELSE ROUND((qty * avg_cost + r.qty * r.cost) / (qty + r.qty), 2) END,
        updated_at = NOW()
      WHERE id = r.id;
      INSERT INTO inventory_moves (account_id, variant_id, qty_change, unit_cost, reason, note, store_order_id)
      VALUES (NEW.account_id, r.id, r.qty, r.cost, 'return', 'Store order ' || NEW.number || ' ' || NEW.status, NEW.id);
    END LOOP;
  END IF;
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  -- A stock problem must never stop a payment from being recorded. Nothing
  -- was changed in the stock; the order says so.
  RAISE WARNING 'store order % stock not changed: %', NEW.number, SQLERRM;
  UPDATE store_orders
  SET note = left(concat_ws(E'\n', 'Stock was not changed for this order. Please correct it in Products.', note), 1000)
  WHERE id = NEW.id;
  RETURN NULL;
END;
$$;

REVOKE ALL ON FUNCTION public.store_order_stock() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS store_order_stock ON store_orders;
CREATE TRIGGER store_order_stock
  AFTER INSERT OR UPDATE OF status ON store_orders
  FOR EACH ROW EXECUTE FUNCTION public.store_order_stock();

SELECT 'store orders now change the stock' AS done;
