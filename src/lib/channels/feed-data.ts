import type { SupabaseClient } from '@supabase/supabase-js'
import { fetchAllPages } from '@/lib/supabase/paged-query'
import { buildFeed, type FeedBuild, type FeedProduct, type FeedVariant } from './product-feed'

/** Read an account's products and build its feed. */
export async function loadFeed(db: SupabaseClient, accountId: string, brand: string): Promise<FeedBuild> {
  type Row = Record<string, unknown>
  const [products, variants, listings] = await Promise.all([
    fetchAllPages<Row>((f, t) =>
      db
        .from('products')
        .select('id, name, description, image_url, page_url, price, price_currency, category, feed_hidden, active')
        .eq('account_id', accountId)
        .order('id')
        .range(f, t),
    ),
    fetchAllPages<Row>((f, t) =>
      db.from('product_variants').select('id, product_id, name, sku, price, qty, position').eq('account_id', accountId).order('id').range(f, t),
    ),
    fetchAllPages<Row>((f, t) => db.from('channel_listings').select('variant_id, tracked').eq('account_id', accountId).order('id').range(f, t)),
  ])
  variants.sort((x, y) => Number(x.position ?? 0) - Number(y.position ?? 0))
  const tracked = new Map<string, boolean | null>()
  for (const l of listings) {
    const prev = tracked.get(l.variant_id as string)
    // Tracked on any store → stock counts.
    tracked.set(l.variant_id as string, prev === true || l.tracked === true ? true : (l.tracked as boolean | null))
  }
  const num = (x: unknown) => (x == null ? null : Number(x))
  return buildFeed(
    products.map((p) => ({ ...p, price: num(p.price) }) as FeedProduct),
    variants.map((v) => ({ ...v, price: num(v.price), qty: Number(v.qty ?? 0) }) as FeedVariant),
    { brand, tracked },
  )
}
