-- Restore Supabase's classic API-role defaults before any table exists.
--
-- Newer Supabase projects can be created with "Grant API access to new
-- tables automatically" turned off. Every later migration was written
-- for the classic behaviour (new tables, sequences and functions in
-- `public` are granted to anon / authenticated / service_role, and
-- specific objects are then locked down with REVOKE). Setting the same
-- defaults first keeps those REVOKEs meaningful. Row Level Security,
-- enabled on every table later on, still decides which rows each user
-- can see.

GRANT USAGE ON SCHEMA public TO anon, authenticated, service_role;

ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON TABLES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;
