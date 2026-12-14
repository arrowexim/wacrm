-- More sales channels: TikTok Shop, BigCommerce and Squarespace.
ALTER TABLE sales_channels DROP CONSTRAINT IF EXISTS sales_channels_kind_check;
ALTER TABLE sales_channels ADD CONSTRAINT sales_channels_kind_check
  CHECK (kind IN ('wix', 'shopify', 'woocommerce', 'godaddy', 'zoho', 'amazon', 'walmart', 'etsy', 'ebay', 'tiktok', 'bigcommerce', 'squarespace', 'other'));
