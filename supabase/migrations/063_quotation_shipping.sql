-- ============================================================
-- 063: shipment tracking on paid orders (quotations).
-- carrier = dhl | fedex | ups | aramex | tnt | usps | delhivery | other
-- ============================================================

ALTER TABLE quotations ADD COLUMN IF NOT EXISTS carrier TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS tracking_number TEXT;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS shipped_at TIMESTAMPTZ;
ALTER TABLE quotations ADD COLUMN IF NOT EXISTS delivered_at TIMESTAMPTZ;

ALTER TABLE quotations DROP CONSTRAINT IF EXISTS quotations_carrier_check;
ALTER TABLE quotations ADD CONSTRAINT quotations_carrier_check
  CHECK (carrier IS NULL OR carrier IN ('dhl', 'fedex', 'ups', 'aramex', 'tnt', 'usps', 'delhivery', 'other'));
