-- Deleting a login (Supabase dashboard, admin API, account closure) used to fail
-- with "violates foreign key constraint accounts_owner_user_id_fkey", because
-- accounts.owner_user_id is ON DELETE RESTRICT.
--
-- This trigger runs just before a user is removed from auth.users and, for
-- every workspace that user owns:
--   * if the workspace has other members, ownership passes to the longest-
--     standing admin (or, failing that, the longest-standing member), so the
--     team keeps its data;
--   * if the owner was the only member, the workspace is deleted, and every
--     account-scoped table cascades with it.
-- The RESTRICT foreign key stays as a safety net for any other path.

CREATE OR REPLACE FUNCTION public.handle_owner_user_delete()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_account_id UUID;
  v_successor UUID;
BEGIN
  FOR v_account_id IN
    SELECT id FROM public.accounts WHERE owner_user_id = OLD.id
  LOOP
    SELECT p.user_id
    INTO v_successor
    FROM public.profiles p
    WHERE p.account_id = v_account_id
      AND p.user_id <> OLD.id
    ORDER BY
      CASE p.account_role
        WHEN 'admin' THEN 0
        WHEN 'agent' THEN 1
        WHEN 'viewer' THEN 2
        ELSE 3
      END,
      p.created_at NULLS LAST,
      p.user_id
    LIMIT 1;

    IF v_successor IS NOT NULL THEN
      UPDATE public.profiles
      SET account_role = 'owner'
      WHERE user_id = v_successor;

      UPDATE public.accounts
      SET owner_user_id = v_successor
      WHERE id = v_account_id;
    ELSE
      DELETE FROM public.accounts WHERE id = v_account_id;
    END IF;
  END LOOP;

  RETURN OLD;
END;
$$;

ALTER FUNCTION public.handle_owner_user_delete() OWNER TO postgres;
REVOKE ALL ON FUNCTION public.handle_owner_user_delete() FROM PUBLIC;

DROP TRIGGER IF EXISTS handle_owner_user_delete ON auth.users;
CREATE TRIGGER handle_owner_user_delete
  BEFORE DELETE ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_owner_user_delete();
