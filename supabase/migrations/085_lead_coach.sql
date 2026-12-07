-- ============================================================
-- 085: AI deal coach. The day the morning coach last ran for a
-- business (so it alerts once a day), and its time zone.
-- ============================================================
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS coach_day DATE;
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS coach_timezone TEXT NOT NULL DEFAULT 'Asia/Kolkata';
