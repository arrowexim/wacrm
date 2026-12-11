-- Theme library: draft themes kept beside the live one (catalogue_links.site).
-- Each entry: { id, name, updated_at, doc }. Publishing swaps a draft with
-- the live theme. Stored on the account's catalogue link row, which is
-- already account-scoped with RLS.
ALTER TABLE catalogue_links ADD COLUMN IF NOT EXISTS site_library JSONB NOT NULL DEFAULT '[]'::jsonb;
