import { describe, expect, it } from 'vitest'
import type { SupabaseClient } from '@supabase/supabase-js'
import { catalogUnits, pricedOptions, resolveCatalogItems, scoreProduct } from './catalog'
import { quoteOrder } from './pricing'
import { parseReplyActions } from './reply-actions'

const chat = (t: string) => new Set(t.toLowerCase().split(/\s+/).map((w) => (w.length > 3 && w.endsWith('s') && !w.endsWith('ss') ? w.slice(0, -1) : w)))

describe('scoreProduct', () => {
  it('needs a product-type word to match', () => {
    expect(scoreProduct('Raw Wavy Hair Extensions', chat('wavy 22 inch'))).toBe(0)
    expect(scoreProduct('Body Wave Swiss Lace Hair Closures', chat('do you have a wavy closure'))).toBeGreaterThan(0)
  })
  it('ranks the closer product higher', () => {
    const c = chat('2x6 curly closure')
    expect(scoreProduct('Curly Lace Closure Human Hair', c)).toBeGreaterThan(scoreProduct('Lace Closure Wig Human Hair', c))
  })
})

describe('catalogUnits', () => {
  it('weighs wigs, deals and closures', () => {
    expect(catalogUnits('Lace Closure Wig Human Hair', '20 Inch / Straight')).toBe(3)
    expect(catalogUnits('Raw Wavy Hair Bundles with Swiss Lace Closure', '16+18+20 CL-18 / 4x4')).toBe(4)
    expect(catalogUnits('Body Wave Swiss Lace Hair Closures', '18 inch / 4x4')).toBe(1)
  })
})

describe('catalog items in a quote', () => {
  it('prices a catalog line from the filled-in catalog data', () => {
    const q = quoteOrder({
      items: [{ product: 'catalog', variant_id: 'x', qty: 2, catalog: { label: 'Closure 18"', unitPrice: 83, units: 1 } }, { product: 'wavy_1b', length: 18, qty: 3 }],
      shipping: 'standard',
    })
    expect(q.lines[0]).toMatchObject({ description: 'Closure 18"', unitPrice: 83, qty: 2 })
    expect(q.subtotal).toBe(83 * 2 + 85 * 3)
  })
  it('refuses a catalog line that was never priced by the server', () => {
    expect(() => quoteOrder({ items: [{ product: 'catalog', variant_id: 'x', qty: 1 }], shipping: 'standard' })).toThrow()
  })
  it('drops any price the model writes into the order tag', () => {
    const r = parseReplyActions('[[ORDER {"items":[{"product":"catalog","variant_id":"abc","qty":1,"catalog":{"label":"x","unitPrice":1,"units":1}}],"shipping":"express"}]]')
    expect(r.order?.items[0]).toEqual({ product: 'catalog', qty: 1, variant_id: 'abc' })
  })
})

describe('what the store shows can be bought', () => {
  const ID = '00000000-0000-4000-8000-000000000001'
  const db = (row: unknown) => {
    const q = { select: () => q, eq: () => q, maybeSingle: async () => ({ data: row }) }
    return { from: () => q } as unknown as SupabaseClient
  }
  const row = (o: { own?: number; product?: number; sibling?: number; currency?: string; active?: boolean }) => ({
    id: ID,
    name: 'Default',
    price: o.own ?? null,
    products: { name: 'Mug', price: o.product ?? null, active: o.active ?? true, category: null, price_currency: o.currency ?? 'USD', product_variants: [{ id: ID, price: o.own ?? null }, { id: 'other', price: o.sibling ?? null }] },
  })
  const buy = (r: unknown, rates?: { code: string; rate: number }[]) =>
    resolveCatalogItems(db(r), 'acc', { items: [{ product: 'catalog', variant_id: ID, qty: 1 }], shipping: 'standard' }, rates).then((o) => o.items[0].catalog)

  it('sells an option at the product price when options have none of their own', async () => {
    expect(await buy(row({ product: 24.5 }))).toMatchObject({ label: 'Mug', unitPrice: 24.5 })
    expect(await buy(row({ own: 30, product: 24.5 }))).toMatchObject({ unitPrice: 30 })
  })
  it('refuses unpriced, hidden and unconvertible items', async () => {
    await expect(buy(row({}))).rejects.toThrow('not for sale')
    await expect(buy(row({ product: 24.5, sibling: 9 }))).rejects.toThrow('not for sale')
    await expect(buy(row({ product: 24.5, active: false }))).rejects.toThrow('not for sale')
    await expect(buy(row({ product: 499, currency: 'INR' }))).rejects.toThrow('not for sale')
    expect(await buy(row({ product: 499, currency: 'INR' }), [{ code: 'INR', rate: 83 }])).toMatchObject({ unitPrice: 6.01 })
  })
  it('refuses a sold-out item in the store checkout only', async () => {
    // The stock read returns the tracked options with none left.
    const withStock = (soldOut: string[]) => {
      const q: Record<string, unknown> = { maybeSingle: async () => ({ data: row({ product: 24.5 }) }), range: async () => ({ data: soldOut.map((id) => ({ id })), error: null }) }
      for (const k of ['select', 'eq', 'lte', 'in', 'limit', 'order']) q[k] = () => q
      return { from: () => q } as unknown as SupabaseClient
    }
    const order = { items: [{ product: 'catalog', variant_id: ID, qty: 1 }], shipping: 'standard' as const }
    await expect(resolveCatalogItems(withStock([ID]), 'acc', order, [], { stock: true })).rejects.toThrow('Mug is sold out')
    expect((await resolveCatalogItems(withStock([]), 'acc', order, [], { stock: true })).items[0].catalog).toMatchObject({ unitPrice: 24.5 })
    expect((await resolveCatalogItems(withStock([ID]), 'acc', order)).items[0].catalog).toMatchObject({ unitPrice: 24.5 })
  })
  it('refuses more than what is left in the store checkout only', async () => {
    const order = (qty: number) => ({ items: [{ product: 'catalog', variant_id: ID, qty }], shipping: 'standard' as const })
    const left = (qty: number) => db({ ...row({ product: 24.5 }), qty })
    await expect(resolveCatalogItems(left(2), 'acc', order(3), [], { stock: true })).rejects.toThrow('Only 2 left of Mug. Please order 2 or fewer.')
    await expect(resolveCatalogItems(left(1.5), 'acc', order(2), [], { stock: true })).rejects.toThrow('Only 1 left of Mug. Please order 1.')
    expect((await resolveCatalogItems(left(2), 'acc', order(2), [], { stock: true })).items[0].qty).toBe(2)
    expect((await resolveCatalogItems(left(2), 'acc', order(3))).items[0].qty).toBe(3)
  })
  it('gives every size the product price', () => {
    expect(pricedOptions([{ id: 's', price: null }, { id: 'm', price: null }], 10).map((v) => v.price)).toEqual([10, 10])
    expect(pricedOptions([{ id: 's', price: null }, { id: 'm', price: 12 }], 10).map((v) => v.id)).toEqual(['m'])
  })
})
