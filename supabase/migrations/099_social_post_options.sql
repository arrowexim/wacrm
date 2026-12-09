-- ============================================================
-- 099: per-post options for networks that need choices on every
-- post (TikTok: inbox or direct, audience, comments/duet/stitch,
-- commercial content disclosure).
-- ============================================================

ALTER TABLE social_posts ADD COLUMN IF NOT EXISTS options JSONB NOT NULL DEFAULT '{}'::jsonb;
