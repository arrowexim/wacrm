-- ============================================================
-- 081: Per-business menu. Which Sellora sections show in the
-- sidebar and the phone app (see src/lib/navigation/modules.ts).
-- {"hidden": [...], "shown": [...]}; hiding never deletes data.
-- ============================================================
ALTER TABLE accounts ADD COLUMN IF NOT EXISTS menu_prefs JSONB NOT NULL DEFAULT '{}'::jsonb;
