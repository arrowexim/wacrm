import type { SupabaseClient } from '@supabase/supabase-js'
import { buildFeed, type FeedBuild, type FeedProduct, type FeedVariant } from './product-feed'

/** Read an account's products and build its feed. */
export async function loadFeed(db: SupabaseClient, accountId: string, brand: string): Promise<FeedBuild> {
  const [{ data: products, error }, { data: variants }, { data: listings }] = await Promise.all([
    db
      .from('products')
      .select('id, name, description, image_url, page_url, price, price_currency, category, feed_hidden, active')
      .eq('account_id', accountId)
      .limit(20000),
    db.from('product_variants').select('id, product_id, name, sku, price, qty').eq('account_id', accountId).order('position').limit(50000),
    db.from('channel_listings').select('variant_id, tracked').eq('account_id', accountId).limit(50000),
  ])
  if (error) throw new Error(error.message)
  const tracked = new Map<string, boolean | null>()
  for (const l of listings ?? []) {
    const prev = tracked.get(l.variant_id as string)
    // Tracked on any store → stock counts.
    tracked.set(l.variant_id as string, prev === true || l.tracked === true ? true : (l.tracked as boolean | null))
  }
  const num = (x: unknown) => (x == null ? null : Number(x))
  return buildFeed(
    (products ?? []).map((p) => ({ ...p, price: num(p.price) }) as FeedProduct),
    (variants ?? []).map((v) => ({ ...v, price: num(v.price), qty: Number(v.qty ?? 0) }) as FeedVariant),
    { brand, tracked },
  )
}
