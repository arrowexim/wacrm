-- ============================================================
-- 072: invoices — proforma and commercial invoices for any business.
--
-- invoice_settings  one row per account: the seller details printed on
--                   every invoice (name, address, tax ID, IEC, LUT,
--                   bank), the number prefixes and the next numbers.
-- invoices          one row per invoice. Lines and the seller details
--                   are copied in when it is made, so a printed invoice
--                   never changes when the settings do. It can start
--                   from a quote or a store order, or be typed in.
--
-- Members read both; writes go through the API (service role).
-- next_invoice_number hands out numbers one at a time, so two people
-- never get the same number.
-- ============================================================

CREATE TABLE IF NOT EXISTS invoice_settings (
  account_id UUID PRIMARY KEY REFERENCES accounts(id) ON DELETE CASCADE,
  seller_name TEXT,
  seller_address TEXT,
  seller_country TEXT,
  seller_phone TEXT,
  seller_email TEXT,
  tax_id TEXT,
  iec TEXT,
  lut_arn TEXT,
  bank_details TEXT,
  invoice_prefix TEXT NOT NULL DEFAULT 'INV-' CHECK (char_length(invoice_prefix) <= 20),
  proforma_prefix TEXT NOT NULL DEFAULT 'PI-' CHECK (char_length(proforma_prefix) <= 20),
  next_invoice INTEGER NOT NULL DEFAULT 1 CHECK (next_invoice >= 1),
  next_proforma INTEGER NOT NULL DEFAULT 1 CHECK (next_proforma >= 1),
  default_currency TEXT NOT NULL DEFAULT 'USD',
  default_terms TEXT,
  default_hs_code TEXT,
  footer TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS invoices (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id UUID NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL CHECK (kind IN ('proforma', 'commercial')),
  number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'issued' CHECK (status IN ('issued', 'paid', 'void')),
  issued_on DATE NOT NULL DEFAULT CURRENT_DATE,
  due_on DATE,
  currency TEXT NOT NULL DEFAULT 'USD' CHECK (char_length(currency) = 3),
  buyer_name TEXT,
  buyer_company TEXT,
  buyer_address TEXT,
  buyer_country TEXT,
  buyer_phone TEXT,
  buyer_email TEXT,
  lines JSONB NOT NULL DEFAULT '[]'::jsonb,
  subtotal NUMERIC(14,2) NOT NULL DEFAULT 0,
  discount NUMERIC(14,2) NOT NULL DEFAULT 0,
  shipping NUMERIC(14,2) NOT NULL DEFAULT 0,
  fee NUMERIC(14,2) NOT NULL DEFAULT 0,
  tax NUMERIC(14,2) NOT NULL DEFAULT 0,
  total NUMERIC(14,2) NOT NULL DEFAULT 0,
  notes TEXT,
  terms TEXT,
  seller JSONB NOT NULL DEFAULT '{}'::jsonb,
  quotation_id UUID REFERENCES quotations(id) ON DELETE SET NULL,
  channel_order_id UUID REFERENCES channel_orders(id) ON DELETE SET NULL,
  contact_id UUID REFERENCES contacts(id) ON DELETE SET NULL,
  paid_at TIMESTAMPTZ,
  created_by UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (account_id, kind, number)
);
CREATE INDEX IF NOT EXISTS idx_invoices_account ON invoices(account_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_invoices_quotation ON invoices(quotation_id) WHERE quotation_id IS NOT NULL;

ALTER TABLE invoice_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE invoices ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS invoice_settings_select ON invoice_settings;
CREATE POLICY invoice_settings_select ON invoice_settings FOR SELECT USING (is_account_member(account_id));
DROP POLICY IF EXISTS invoices_select ON invoices;
CREATE POLICY invoices_select ON invoices FOR SELECT USING (is_account_member(account_id));

-- Next number for an account and kind, e.g. 'INV-0007'. Creates the
-- settings row on first use. Service role only.
CREATE OR REPLACE FUNCTION public.next_invoice_number(p_account_id UUID, p_kind TEXT)
RETURNS TEXT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_prefix TEXT;
  v_n INTEGER;
BEGIN
  IF p_kind NOT IN ('proforma', 'commercial') THEN
    RAISE EXCEPTION 'Unknown invoice kind %', p_kind USING ERRCODE = '22023';
  END IF;
  INSERT INTO invoice_settings (account_id) VALUES (p_account_id) ON CONFLICT (account_id) DO NOTHING;
  IF p_kind = 'proforma' THEN
    UPDATE invoice_settings SET next_proforma = next_proforma + 1, updated_at = NOW()
    WHERE account_id = p_account_id
    RETURNING proforma_prefix, next_proforma - 1 INTO v_prefix, v_n;
  ELSE
    UPDATE invoice_settings SET next_invoice = next_invoice + 1, updated_at = NOW()
    WHERE account_id = p_account_id
    RETURNING invoice_prefix, next_invoice - 1 INTO v_prefix, v_n;
  END IF;
  RETURN v_prefix || lpad(v_n::TEXT, 4, '0');
END;
$$;

REVOKE ALL ON FUNCTION public.next_invoice_number(UUID, TEXT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.next_invoice_number(UUID, TEXT) FROM anon, authenticated;
GRANT EXECUTE ON FUNCTION public.next_invoice_number(UUID, TEXT) TO service_role;

-- redeem_invitation (as 068) also guards the invoice tables.
CREATE OR REPLACE FUNCTION public.redeem_invitation(
  p_token_hash TEXT
) RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_caller_id UUID := auth.uid();
  v_inv account_invitations%ROWTYPE;
  v_old_account_id UUID;
  v_old_account_owner UUID;
  v_has_other_members BOOLEAN;
  v_has_data BOOLEAN;
BEGIN
  IF v_caller_id IS NULL THEN
    RAISE EXCEPTION 'Unauthorized' USING ERRCODE = '42501';
  END IF;

  SELECT * INTO v_inv
  FROM account_invitations
  WHERE token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Invitation not found' USING ERRCODE = '22023';
  END IF;
  IF v_inv.accepted_at IS NOT NULL THEN
    RAISE EXCEPTION 'Invitation has already been redeemed'
      USING ERRCODE = '22023';
  END IF;
  IF v_inv.expires_at <= NOW() THEN
    RAISE EXCEPTION 'Invitation has expired' USING ERRCODE = '22023';
  END IF;

  SELECT p.account_id, a.owner_user_id
  INTO v_old_account_id, v_old_account_owner
  FROM profiles p
  JOIN accounts a ON a.id = p.account_id
  WHERE p.user_id = v_caller_id
  FOR UPDATE OF p, a;

  IF v_old_account_id IS NULL THEN
    RAISE EXCEPTION 'Caller has no profile' USING ERRCODE = '42501';
  END IF;

  IF v_old_account_id = v_inv.account_id THEN
    RAISE EXCEPTION 'You are already a member of this account'
      USING ERRCODE = '23505';
  END IF;

  IF v_old_account_owner <> v_caller_id THEN
    RAISE EXCEPTION 'You are already in a shared account; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM profiles
    WHERE account_id = v_old_account_id
      AND user_id <> v_caller_id
  ) INTO v_has_other_members;

  IF v_has_other_members THEN
    RAISE EXCEPTION 'Your account has other members; remove them or transfer ownership before joining another account'
      USING ERRCODE = '23505';
  END IF;

  SELECT EXISTS (
    SELECT 1 FROM contacts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM conversations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM broadcasts WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_logs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM automation_pending_executions WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flows WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM flow_runs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM pipelines WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM deals WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM message_templates WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tags WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM custom_fields WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM contact_notes WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM whatsapp_config WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM api_keys WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM webhook_endpoints WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quick_replies WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM notifications WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_configs WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_documents WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_knowledge_chunks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM ai_usage_log WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM raw_lots WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM production_batches WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_items WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM stock_moves WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM quotations WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM products WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM product_variants WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM inventory_moves WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM leads WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM tasks WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM sales_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM sales_channels WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM channel_listings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM channel_orders WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM lead_feeds WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM invoice_settings WHERE account_id = v_old_account_id
    UNION ALL SELECT 1 FROM invoices WHERE account_id = v_old_account_id
    LIMIT 1
  ) INTO v_has_data;

  IF v_has_data THEN
    RAISE EXCEPTION 'Your account already contains data; sign up with a different email to join this one'
      USING ERRCODE = '23505';
  END IF;

  UPDATE profiles
  SET account_id = v_inv.account_id,
      account_role = v_inv.role
  WHERE user_id = v_caller_id;

  UPDATE account_invitations
  SET accepted_at = NOW(),
      accepted_by_user_id = v_caller_id
  WHERE id = v_inv.id;

  DELETE FROM accounts WHERE id = v_old_account_id;

  RETURN v_inv.account_id;
END;
$$;


REVOKE ALL ON FUNCTION public.redeem_invitation(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.redeem_invitation(TEXT) TO authenticated;
