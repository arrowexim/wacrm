import { describe, expect, it, vi } from 'vitest'
import { createHmac } from 'node:crypto'
import { bcStockId, bigcommerceAdapter, mapBcOrder, mapBcProduct, normalizeStoreHash } from './bigcommerce'
import { mapSqOrder, mapSqProduct, squarespaceAdapter } from './squarespace'
import { mapTikTokOrder, mapTikTokProduct, tiktokSign } from './tiktok'

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('BigCommerce', () => {
  it('reads the store hash from a path or alone', () => {
    expect(normalizeStoreHash('https://api.bigcommerce.com/stores/Abc123x/v3/')).toBe('abc123x')
    expect(normalizeStoreHash('abc123x')).toBe('abc123x')
    expect(normalizeStoreHash('no spaces allowed!')).toBeNull()
  })
  it('maps variant products with variant stock', () => {
    const p = mapBcProduct({
      id: 7, name: 'Tee', inventory_tracking: 'variant', images: [{ url_standard: 'https://x/a.jpg', is_thumbnail: true }],
      variants: [
        { id: 1, product_id: 7, sku: 'T-S', calculated_price: 20, inventory_level: 3, option_values: [{ label: 'S', option_display_name: 'Size' }] },
        { id: 2, product_id: 7, sku: 'T-M', calculated_price: 20, inventory_level: 0, option_values: [{ label: 'M', option_display_name: 'Size' }] },
      ],
    })
    expect(p.optionName).toBe('Size')
    expect(p.variants.map((v) => [v.name, v.qty, v.inventoryItemId])).toEqual([['S', 3, bcStockId(7, 1)], ['M', 0, bcStockId(7, 2)]])
  })
  it('maps order statuses', () => {
    const o = mapBcOrder({ id: 101, status_id: 11, currency_code: 'USD', total_inc_tax: '45.50', billing_address: { first_name: 'Ana', last_name: 'Ruiz', country_iso2: 'ES' } }, [{ product_id: 7, variant_id: 1, name: 'Tee', quantity: 2, price_inc_tax: '22.75' }])
    expect([o.status, o.payment_status, o.fulfillment_status, o.total, o.buyer_name]).toEqual(['APPROVED', 'PAID', 'NOT_FULFILLED', 45.5, 'Ana Ruiz'])
    expect(mapBcOrder({ id: 1, status_id: 5 }, []).status).toBe('CANCELED')
    expect(mapBcOrder({ id: 1, status_id: 10 }, []).fulfillment_status).toBe('FULFILLED')
  })
  it('sends variant stock in one batch', async () => {
    const f = vi.fn(async () => new Response(null, { status: 204 }))
    const r = await bigcommerceAdapter({ storeHash: 'abc', accessToken: 'x'.repeat(30) }, f as unknown as typeof fetch).setStock([{ inventoryItemId: 'v:7:1', revision: null, quantity: 4.7 }])
    expect(r).toEqual([{ id: 'v:7:1', ok: true }])
    const [url, init] = f.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://api.bigcommerce.com/stores/abc/v3/catalog/variants')
    expect(JSON.parse(String(init.body))).toEqual([{ id: 1, inventory_level: 4 }])
  })
})

describe('Squarespace', () => {
  it('maps products and paid orders', () => {
    const p = mapSqProduct({ id: 'p1', name: 'Mug', variantAttributes: ['Color'], variants: [{ id: 'v1', sku: 'M-R', attributes: { Color: 'Red' }, pricing: { basePrice: { value: '12.00' } }, stock: { quantity: 5, unlimited: false } }] })
    expect(p.variants[0]).toMatchObject({ name: 'Red', price: 12, qty: 5, tracked: true, inventoryItemId: 'v1' })
    const o = mapSqOrder({ id: 'o1', orderNumber: '1001', fulfillmentStatus: 'PENDING', grandTotal: { currency: 'USD', value: '30.00' }, customerEmail: 'a@b.co', lineItems: [{ productName: 'Mug', quantity: 2, variantOptions: [{ value: 'Red' }] }] })
    expect([o.payment_status, o.fulfillment_status, o.total, o.items[0].option]).toEqual(['PAID', 'NOT_FULFILLED', 30, 'Red'])
  })
  it('connects with the site id', async () => {
    const f = vi.fn(async () => json({ id: 'site123', url: 'https://shop.example.com', siteTitle: 'Shop' }))
    const info = await squarespaceAdapter({ apiKey: 'k'.repeat(30) }, f as unknown as typeof fetch).connect()
    expect(info).toMatchObject({ externalId: 'site123', name: 'Shop' })
    const init = (f.mock.calls[0] as unknown as [string, RequestInit])[1]
    expect((init.headers as Record<string, string>)['User-Agent']).toBeTruthy()
  })
})

describe('TikTok Shop', () => {
  it('signs requests the TikTok way', () => {
    const secret = 'sec'
    const sig = tiktokSign(secret, '/order/202309/orders/search', { app_key: 'k', timestamp: '1', shop_cipher: 'c', access_token: 'skip', sign: 'skip' }, '{"a":1}')
    const expected = createHmac('sha256', secret).update('sec/order/202309/orders/searchapp_keykshop_cipherctimestamp1{"a":1}sec').digest('hex')
    expect(sig).toBe(expected)
  })
  it('maps products and groups order lines per SKU', () => {
    const p = mapTikTokProduct({ id: 'P', title: 'Hoodie', skus: [{ id: 'S1', seller_sku: 'H-M', price: { sale_price: '40' }, inventory: [{ quantity: 6, warehouse_id: 'W' }], sales_attributes: [{ name: 'Size', value_name: 'M' }] }] })
    expect(p.variants[0]).toMatchObject({ name: 'M', qty: 6, inventoryItemId: 'P:S1:W', price: 40 })
    const o = mapTikTokOrder({ id: 'O', status: 'AWAITING_SHIPMENT', payment: { currency: 'GBP', total_amount: '80' }, create_time: 1700000000, line_items: [{ sku_id: 'S1', product_name: 'Hoodie', sale_price: '40' }, { sku_id: 'S1', product_name: 'Hoodie', sale_price: '40' }] })
    expect([o.payment_status, o.fulfillment_status, o.items.length, o.items[0].qty]).toEqual(['PAID', 'NOT_FULFILLED', 1, 2])
    expect(mapTikTokOrder({ id: 'X', status: 'DELIVERED' }).fulfillment_status).toBe('FULFILLED')
    expect(mapTikTokOrder({ id: 'Y', status: 'UNPAID' }).payment_status).toBe('NOT_PAID')
  })
})
