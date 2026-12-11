-- Store content kept apart from themes: your own pages, blog posts,
-- navigation menus, preferences (SEO, password, analytics) and app
-- embeds. On the account's catalogue link row (already account-scoped).
ALTER TABLE catalogue_links ADD COLUMN IF NOT EXISTS store_content JSONB NOT NULL DEFAULT '{}'::jsonb;
