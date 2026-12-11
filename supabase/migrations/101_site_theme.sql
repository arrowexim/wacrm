-- Website themes: the storefront's theme, texts and sections, edited in
-- Catalogue & website → Website and rendered at /c/[token].
-- Stored on the existing per-account catalogue link (already
-- account-scoped with RLS and in redeem_invitation), so no new table.
ALTER TABLE catalogue_links ADD COLUMN IF NOT EXISTS site JSONB;
