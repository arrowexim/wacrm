-- 070: owner's rule — a marketplace lead needs a phone number or an email.
-- Remove leads brought in automatically (they carry external_id) that
-- have neither, or only a masked email (xxx.xxxx@gmail.com). Leads
-- typed in by hand or from WhatsApp are not touched.
DELETE FROM leads
WHERE external_id IS NOT NULL
  AND source IN ('alibaba', 'indiamart', 'tradeindia', 'globalsources', 'exportersindia')
  AND (phone IS NULL OR btrim(phone) = '')
  AND (email IS NULL OR btrim(email) = '' OR split_part(email, '@', 1) ~ '^[xX.*_-]+$');
