// Everything the storefront shows, loaded for one account. Used by the
// public page and by the editor's live preview, so both render the same.

import type { SupabaseClient } from '@supabase/supabase-js'
import { mergeBotPhotos, PRICE_PHOTO_KEY, type BotPhotoRow } from '@/lib/share'
import { PRICE_LIST, SAMPLE_KIT } from '@/lib/sales/pricing'
import { MARKETPLACE_CATEGORIES } from '@/lib/sales/catalog'
import { cleanSite, type SiteConfig } from './config'
import type { CatalogProduct, PriceRow } from '@/components/site/basket'

export interface StoreData {
  title: string
  note: string | null
  whatsapp: string | null
  site: SiteConfig
  priceRows: PriceRow[]
  sampleKit: { label: string; price: number }
  products: CatalogProduct[]
  gallery: { key: string; image: string; caption: string; url: string }[]
}

interface ProductRow {
  id: string
  name: string
  category: string | null
  image_url: string | null
  page_url: string | null
  product_variants: { id: string; name: string; price: number | null }[]
}

/** Bundle rows are already in the price list; skip plain bundles in Products. */
const isPlainBundle = (name: string) => /\bbundle\b/i.test(name) && !/(deal|\+|closure|frontal|double|drawn)/i.test(name)

export async function loadStore(
  db: SupabaseClient,
  link: { account_id: string; title: string | null; note: string | null; whatsapp: string | null; site?: unknown },
): Promise<StoreData> {
  const [{ data: account }, { data: own }, { data: prods }] = await Promise.all([
    db.from('accounts').select('name').eq('id', link.account_id).maybeSingle(),
    db.from('bot_photos').select('key, image_url, caption, page_url').eq('account_id', link.account_id),
    db
      .from('products')
      .select('id, name, category, image_url, page_url, product_variants(id, name, price)')
      .eq('account_id', link.account_id)
      .eq('active', true)
      .order('name')
      .limit(400),
  ])
  const photos = mergeBotPhotos(own as BotPhotoRow[] | null)

  const priceRows: PriceRow[] = Object.entries(PRICE_LIST).map(([code, p]) => ({
    code,
    label: p.label,
    prices: p.prices as Record<number, number>,
    photo: photos[PRICE_PHOTO_KEY[code]]?.image ?? null,
  }))

  const products: CatalogProduct[] = ((prods ?? []) as ProductRow[])
    .filter((p) => !MARKETPLACE_CATEGORIES.includes(p.category ?? '') && !isPlainBundle(p.name))
    .map((p) => ({
      id: p.id,
      name: p.name,
      image: p.image_url,
      url: p.page_url,
      options: (p.product_variants ?? [])
        .filter((v) => typeof v.price === 'number' && v.price > 0)
        .map((v) => ({ id: v.id, name: v.name || 'Standard', price: Number(v.price) }))
        .sort((a, b) => a.price - b.price),
    }))
    .filter((p) => p.options.length > 0)
    .slice(0, 60)

  const shown = new Set(Object.values(PRICE_PHOTO_KEY))
  const gallery = Object.entries(photos)
    .filter(([k]) => !shown.has(k))
    .map(([key, ph]) => ({ key, image: ph.image, caption: ph.caption, url: ph.url }))

  return {
    title: link.title || account?.name || 'Catalogue',
    note: link.note,
    whatsapp: link.whatsapp,
    site: cleanSite(link.site),
    priceRows,
    sampleKit: { label: SAMPLE_KIT.label, price: SAMPLE_KIT.price },
    products,
    gallery,
  }
}
