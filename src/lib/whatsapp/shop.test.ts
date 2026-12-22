import { describe, expect, it, vi } from 'vitest'
import { catalogRequests, findOrCreateCatalog, orderLines, orderSummary, type ShopProduct } from './shop'
import { validateInteractivePayload } from './interactive'

const p = (x: Partial<ShopProduct>): ShopProduct => ({ id: 'p1', name: 'Wool Throw', description: 'Soft', image_url: 'https://x.test/a.jpg', price: 129, price_currency: 'USD', category: 'Textiles', active: true, variants: [], ...x })
const url = { productUrl: (id: string) => `https://orchidbird.com/c/t/products/${id}`, brand: 'Hearth' }

describe('WhatsApp shop catalog', () => {
  it('makes one item per option, grouped, with price, photo and link', () => {
    const { requests } = catalogRequests([p({ variants: [{ id: 'v1', name: 'Oatmeal', price: null, qty: 3, sku: 'WT-1' }, { id: 'v2', name: 'Charcoal', price: 139, qty: 0, sku: null }] })], url)
    expect(requests.map((r) => r.data.id)).toEqual(['v1', 'v2'])
    expect(requests[0].data).toMatchObject({ title: 'Wool Throw - Oatmeal', price: '129.00 USD', item_group_id: 'p1', link: 'https://orchidbird.com/c/t/products/p1', image_link: 'https://x.test/a.jpg', mpn: 'WT-1', availability: 'in stock' })
    expect(requests[1].data.price).toBe('139.00 USD')
  })
  it('skips products without a photo or price, and removes archived ones', () => {
    const r = catalogRequests([p({ id: 'a', image_url: null }), p({ id: 'b', price: null, variants: [{ id: 'v', name: 'Default', price: null, qty: null, sku: null }] }), p({ id: 'c', active: false, variants: [{ id: 'vc', name: 'Default', price: 5, qty: 1, sku: null }] })], url)
    expect(r.skipped.map((x) => x.why)).toEqual(['no photo', 'no price'])
    expect(r.requests).toEqual([{ method: 'DELETE', data: { id: 'vc' } }])
  })
})

describe('WhatsApp cart orders', () => {
  it('turns a cart into named lines and a total', () => {
    const names = new Map([['v1', { product: 'Wool Throw', option: 'Oatmeal', productId: 'p1' }]])
    const o = orderLines({ product_items: [{ product_retailer_id: 'v1', quantity: '2', item_price: '129', currency: 'usd' }, { product_retailer_id: 'zz', quantity: 1, item_price: 10.5, currency: 'USD' }] }, names)
    expect(o).toMatchObject({ pieces: 3, total: 268.5, currency: 'USD' })
    expect(o.lines[0]).toMatchObject({ description: 'Wool Throw · Oatmeal', qty: 2, lineTotal: 258, variantId: 'v1', productId: 'p1' })
    expect(orderSummary(o.lines, o.total, o.currency)).toBe('🛒 Order: 2 × Wool Throw · Oatmeal, 1 × Item zz. Total USD 268.50')
  })
})

describe('shop messages', () => {
  it('checks product and list payloads', () => {
    expect(validateInteractivePayload({ kind: 'product', body: 'Hi', catalog_id: '123456', retailer_id: 'v1' }).ok).toBe(true)
    expect(validateInteractivePayload({ kind: 'product', body: 'Hi', catalog_id: '', retailer_id: 'v1' }).ok).toBe(false)
    expect(validateInteractivePayload({ kind: 'product_list', header: '', body: 'Hi', catalog_id: '1', sections: [{ title: 'A', retailer_ids: ['x'] }] }).ok).toBe(false)
    expect(validateInteractivePayload({ kind: 'product_list', header: 'Ours', body: 'Hi', catalog_id: '1', sections: [{ title: 'A', retailer_ids: Array.from({ length: 31 }, (_, i) => `r${i}`) }] }).ok).toBe(false)
    expect(validateInteractivePayload({ kind: 'catalog', body: 'Browse' }).ok).toBe(true)
  })
})

describe('findOrCreateCatalog', () => {
  const base = { catalogId: null, phoneNumberId: 'p1', wabaId: 'w1', token: 't', syncedAt: null, note: null }
  const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })

  it('reuses a catalog already linked to the WhatsApp account', async () => {
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async () => json({ data: [{ id: '111222333' }] }))
    await expect(findOrCreateCatalog(base, 'Shop')).resolves.toEqual({ id: '111222333', created: false })
    expect(f).toHaveBeenCalledTimes(1)
    f.mockRestore()
  })

  it('makes one in the owning business when none is linked', async () => {
    const calls: string[] = []
    const f = vi.spyOn(globalThis, 'fetch').mockImplementation(async (url) => {
      const u = String(url)
      calls.push(u)
      if (u.includes('/w1/product_catalogs')) return json({ data: [] })
      if (u.includes('/w1?')) return json({ owner_business_info: { id: 'b9' } })
      return json({ id: '999888777' })
    })
    await expect(findOrCreateCatalog(base, 'Shop')).resolves.toEqual({ id: '999888777', created: true })
    expect(calls[2]).toContain('/b9/owned_product_catalogs')
    f.mockRestore()
  })

  it('needs the WhatsApp account id', async () => {
    await expect(findOrCreateCatalog({ ...base, wabaId: null }, 'Shop')).rejects.toThrow(/Reconnect WhatsApp/)
  })
})

describe('marketplace products', () => {
  it('keeps marketplace listings out of the WhatsApp catalog and removes them', () => {
    const r = catalogRequests([p({ id: 'w1', external_key: 'walmart:abc:1' }), p({ id: 'x1', external_key: 'wix:site:9' })], { productUrl: (id) => `https://x.test/${id}`, brand: 'B' })
    expect(r.marketplace).toBe(1)
    expect(r.requests.find((q) => q.data.id === 'w1')?.method).toBe('DELETE')
    expect(r.requests.find((q) => q.data.id === 'x1')?.method).toBe('UPDATE')
  })
})
