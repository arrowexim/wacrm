import { describe, expect, it, vi } from 'vitest'
import { mapShopifyOrder, mapShopifyProducts, normalizeShop, shopifyAdapter, shopifyToken } from './shopify'
import { mapWooOrder, mapWooProduct, normalizeWooUrl, wooAdapter } from './woocommerce'
import { isSale } from './types'

const json = (body: unknown, status = 200, headers: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', ...headers } })

describe('Shopify', () => {
  it('normalizes the store address', () => {
    expect(normalizeShop('glamvilly')).toBe('glamvilly.myshopify.com')
    expect(normalizeShop('https://Glamvilly.myshopify.com/admin/products')).toBe('glamvilly.myshopify.com')
    expect(normalizeShop('glamvilly.com')).toBeNull()
  })

  it('swaps Client ID and secret for a token, then reuses it', async () => {
    const f = vi.fn().mockImplementation(async () => json({ access_token: 'tok', expires_in: 86399 }))
    const creds = { shop: 'a.myshopify.com', clientId: 'id1', clientSecret: 'sec' }
    expect(await shopifyToken(creds, f)).toBe('tok')
    expect(await shopifyToken(creds, f)).toBe('tok')
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://a.myshopify.com/admin/oauth/access_token')
    expect(String(init.body)).toContain('grant_type=client_credentials')
  })

  it('maps products, variants and tracked stock', () => {
    const [p] = mapShopifyProducts([
      {
        id: 'gid://shopify/Product/1',
        title: 'Wig',
        options: [{ name: 'Length' }],
        featuredMedia: { preview: { image: { url: 'https://cdn/x.jpg' } } },
        variants: {
          nodes: [
            { id: 'gid://shopify/ProductVariant/11', title: '12"', sku: 'W12', price: '200.00', inventoryQuantity: 4, inventoryItem: { id: 'gid://shopify/InventoryItem/7', tracked: true } },
            { id: 'gid://shopify/ProductVariant/12', title: '14"', price: '220', inventoryQuantity: 0, inventoryItem: { id: 'gid://shopify/InventoryItem/8', tracked: false } },
          ],
        },
      },
    ])
    expect(p).toMatchObject({ name: 'Wig', optionName: 'Length', imageUrl: 'https://cdn/x.jpg' })
    expect(p.variants[0]).toMatchObject({ name: '12"', sku: 'W12', price: 200, inventoryItemId: 'gid://shopify/InventoryItem/7', tracked: true, qty: 4 })
    expect(p.variants[1]).toMatchObject({ tracked: false, qty: null })
    const [single] = mapShopifyProducts([
      { id: 'p2', title: 'Kit', options: [{ name: 'Title' }], variants: { nodes: [{ id: 'v', title: 'Default Title' }] } },
    ])
    expect(single.optionName).toBeNull()
    expect(single.variants[0].name).toBe('Default')
  })

  it('maps orders into the shared statuses', () => {
    const m = mapShopifyOrder({
      id: 'gid://shopify/Order/9',
      name: '#1001',
      processedAt: '2026-12-01T10:00:00Z',
      updatedAt: '2026-12-01T11:00:00Z',
      displayFinancialStatus: 'PARTIALLY_REFUNDED',
      displayFulfillmentStatus: 'UNFULFILLED',
      currencyCode: 'USD',
      totalPriceSet: { shopMoney: { amount: '99.50' } },
      email: 'b@x.com',
      shippingAddress: { firstName: 'Ana', lastName: 'Lee', phone: '+44 7000', countryCodeV2: 'GB' },
      lineItems: { nodes: [{ title: 'Wig', variantTitle: '12"', sku: 'W12', quantity: 2, product: { id: 'p1' }, variant: { id: 'v1' } }] },
    })
    expect(m).toMatchObject({ number: '1001', status: 'APPROVED', payment_status: 'PAID', fulfillment_status: 'NOT_FULFILLED', total: 99.5, buyer_name: 'Ana Lee', country: 'GB' })
    expect(m.items[0]).toMatchObject({ external_product_id: 'p1', external_variant_id: 'v1', option: '12"', qty: 2 })
    expect(isSale(m)).toBe(true)
    expect(mapShopifyOrder({ id: 'o', cancelledAt: '2026-12-02T00:00:00Z', displayFinancialStatus: 'PAID' }).status).toBe('CANCELED')
  })

  it('sets stock at the chosen location and reports errors per item', async () => {
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      if (url.includes('graphql')) {
        const body = JSON.parse(String(init.body))
        expect(body.variables.input.quantities[0]).toEqual({
          inventoryItemId: 'i1',
          locationId: 'gid://shopify/Location/5',
          quantity: 3,
          changeFromQuantity: null,
        })
        return json({ data: { inventorySetQuantities: { userErrors: [{ code: 'NOT_TRACKED', field: ['input', 'quantities', '1', 'inventoryItemId'], message: 'x' }] } } })
      }
      return json({ access_token: 'tok2' })
    })
    const a = shopifyAdapter({ shop: 'b.myshopify.com', accessToken: 'shpat' }, { location_id: 'gid://shopify/Location/5' }, f)
    expect(a.canPushStock()).toBe(true)
    const r = await a.setStock([
      { inventoryItemId: 'i1', revision: null, quantity: 3.9 },
      { inventoryItemId: 'i2', revision: null, quantity: 1 },
    ])
    expect(r).toEqual([
      { id: 'i1', ok: true, error: undefined },
      { id: 'i2', ok: false, error: 'NOT_TRACKED' },
    ])
  })
})

describe('WooCommerce', () => {
  it('normalizes the site address and requires https', () => {
    expect(normalizeWooUrl('shop.example.com/')).toBe('https://shop.example.com')
    expect(normalizeWooUrl('https://shop.example.com/wp-admin/')).toBe('https://shop.example.com')
    expect(normalizeWooUrl('http://shop.example.com')).toBeNull()
  })

  it('maps simple and variable products', () => {
    const simple = mapWooProduct({ id: 5, name: 'Kit', type: 'simple', sku: 'K1', price: '199', manage_stock: true, stock_quantity: 6 }, [])
    expect(simple.variants).toEqual([
      { externalVariantId: '5', name: 'Default', sku: 'K1', price: 199, inventoryItemId: '5', revision: null, tracked: true, qty: 6 },
    ])
    const variable = mapWooProduct(
      { id: 7, name: 'Bundle', type: 'variable', attributes: [{ name: 'Length', variation: true }] },
      [
        { id: 70, sku: 'B12', price: '40', manage_stock: true, stock_quantity: 2, attributes: [{ name: 'Length', option: '12"' }] },
        { id: 71, price: '45', manage_stock: 'parent', attributes: [{ name: 'Length', option: '14"' }] },
      ],
    )
    expect(variable.optionName).toBe('Length')
    expect(variable.variants[0]).toMatchObject({ externalVariantId: '70', name: '12"', inventoryItemId: '7:70', tracked: true, qty: 2 })
    expect(variable.variants[1]).toMatchObject({ name: '14"', tracked: false, qty: null })
  })

  it('maps order states', () => {
    const m = mapWooOrder({
      id: 88,
      number: '88',
      status: 'processing',
      currency: 'USD',
      total: '120.00',
      date_created_gmt: '2026-12-01T10:00:00',
      date_modified_gmt: '2026-12-01T10:05:00',
      billing: { first_name: 'Sam', last_name: 'Doe', email: 's@x.com', phone: '+1555', country: 'US' },
      line_items: [{ name: 'Bundle', product_id: 7, variation_id: 70, quantity: 3, price: 40, meta_data: [{ display_key: 'Length', display_value: '12"' }] }],
    })
    expect(m).toMatchObject({ status: 'APPROVED', payment_status: 'PAID', ordered_at: '2026-12-01T10:00:00Z', buyer_name: 'Sam Doe', country: 'US' })
    expect(m.items[0]).toMatchObject({ external_product_id: '7', external_variant_id: '70', option: '12"', qty: 3 })
    expect(mapWooOrder({ id: 1, status: 'on-hold' }).payment_status).toBe('NOT_PAID')
    expect(mapWooOrder({ id: 2, status: 'cancelled' }).status).toBe('CANCELED')
    expect(mapWooOrder({ id: 3, status: 'completed' }).fulfillment_status).toBe('FULFILLED')
  })

  it('pages orders by modified date and sends stock in batches', async () => {
    const calls: string[] = []
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`)
      if (url.includes('/orders')) return json([], 200, { 'x-wp-totalpages': '3' })
      if (url.endsWith('/products/batch')) return json({ update: [{ id: 5 }] })
      return json({ update: [{ id: 70 }, { id: 71, error: { message: 'bad' } }] })
    })
    const a = wooAdapter({ url: 'https://s.com', key: 'ck_1', secret: 'cs_1' }, f)
    const page = await a.ordersPage('2026-12-01T00:00:00.000Z', null)
    expect(page.next).toBe('2')
    expect(calls[0]).toContain('orderby=modified')
    expect(calls[0]).toContain('modified_after=2026-12-01T00%3A00%3A00')
    const r = await a.setStock([
      { inventoryItemId: '5', revision: null, quantity: 4 },
      { inventoryItemId: '7:70', revision: null, quantity: 1 },
      { inventoryItemId: '7:71', revision: null, quantity: 0 },
    ])
    expect(r.map((x) => x.ok)).toEqual([true, true, false])
    expect(calls).toContain('POST https://s.com/wp-json/wc/v3/products/7/variations/batch')
  })
})
