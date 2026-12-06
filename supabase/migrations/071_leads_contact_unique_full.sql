-- WhatsApp lead capture upserts ON CONFLICT (account_id, contact_id).
-- Postgres can't match that to the partial index from 065 (it would need
-- the index's WHERE clause too), so every capture failed with
-- "no unique or exclusion constraint matching the ON CONFLICT
-- specification" and no WhatsApp buyer became a lead.
--
-- A plain unique index does the same job: NULL contact ids are still
-- allowed more than once (NULLs never collide), and existing rows are
-- already unique because the partial index enforced it.

DROP INDEX IF EXISTS uq_leads_contact;
CREATE UNIQUE INDEX IF NOT EXISTS uq_leads_account_contact ON leads(account_id, contact_id);
