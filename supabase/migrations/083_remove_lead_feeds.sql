-- ============================================================
-- 083: TradeIndia and enquiry-email lead feeds were removed from
-- Sellora. Delete their saved connections (including the stored,
-- encrypted keys and mailbox passwords). Leads they brought in stay.
-- The table stays (redeem_invitation still checks it).
-- ============================================================
DELETE FROM lead_feeds;
