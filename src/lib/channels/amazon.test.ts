import { describe, expect, it, vi } from 'vitest'
import { amazonAdapter, amazonToken, mapAmazonListings, mapAmazonOrder, parseAmazonStockId } from './amazon'
import { isSale } from './types'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const creds = (over: Record<string, string> = {}) => ({
  clientId: 'amzn1.application-oa2-client.x',
  clientSecret: 'secret',
  refreshToken: 'Atzr|refresh',
  sellerId: 'A1SELLER',
  marketplaceId: 'ATVPDKIKX0DER',
  ...over,
})

describe('Amazon', () => {
  it('swaps the refresh token for an access token once', async () => {
    const f = vi.fn().mockImplementation(async () => json({ access_token: 'Atza|tok', expires_in: 3600 }))
    const c = creds({ refreshToken: 'Atzr|once' })
    expect(await amazonToken(c, f)).toBe('Atza|tok')
    expect(await amazonToken(c, f)).toBe('Atza|tok')
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://api.amazon.com/auth/o2/token')
    expect(String(init.body)).toContain('grant_type=refresh_token')
  })

  it('explains refused keys', async () => {
    const f = vi.fn().mockImplementation(async () => json({ error: 'invalid_grant' }, 400))
    await expect(amazonToken(creds({ refreshToken: 'Atzr|bad' }), f)).rejects.toThrow(/did not accept/)
  })

  it('maps orders: pending is unpaid, shipped is fulfilled, cancelled is not a sale', () => {
    const base = {
      createdTime: '2026-12-01T10:00:00Z',
      lastUpdatedTime: '2026-12-02T10:00:00Z',
      proceeds: { grandTotal: { amount: '180.00', currencyCode: 'USD' } },
      orderItems: [{ orderItemId: '1', quantityOrdered: 2, product: { asin: 'B0X', title: 'Wavy 18"', sellerSku: 'W18', price: { unitPrice: { amount: '90.00', currencyCode: 'USD' } } } }],
    }
    const shipped = mapAmazonOrder({ ...base, orderId: '111-1', fulfillment: { fulfillmentStatus: 'SHIPPED', fulfilledBy: 'MERCHANT' } })
    expect(shipped).toMatchObject({ external_id: '111-1', status: 'APPROVED', payment_status: 'PAID', fulfillment_status: 'FULFILLED', total: 180, currency: 'USD' })
    expect(shipped.items[0]).toMatchObject({ sku: 'W18', qty: 2, price: 90 })
    expect(isSale(shipped)).toBe(true)
    const pending = mapAmazonOrder({ ...base, orderId: '111-2', fulfillment: { fulfillmentStatus: 'PENDING' } })
    expect(isSale(pending)).toBe(false)
    const cancelled = mapAmazonOrder({ ...base, orderId: '111-3', fulfillment: { fulfillmentStatus: 'CANCELLED' } })
    expect(cancelled.status).toBe('CANCELED')
    expect(isSale(cancelled)).toBe(false)
  })

  it('imports listings and only lets seller-fulfilled ones take stock', () => {
    const p = mapAmazonListings(
      [
        { sku: 'W18', summaries: [{ marketplaceId: 'ATVPDKIKX0DER', productType: 'HAIR_EXTENSION', itemName: 'Wavy 18"', mainImage: { link: 'https://m.media-amazon.com/x.jpg' } }], fulfillmentAvailability: [{ fulfillmentChannelCode: 'DEFAULT', quantity: 7 }], offers: [{ offerType: 'B2C', price: { amount: '90', currencyCode: 'USD' } }] },
        { sku: 'FBA1', summaries: [{ itemName: 'FBA item' }], fulfillmentAvailability: [{ fulfillmentChannelCode: 'AMAZON_NA', quantity: 3 }] },
        { sku: 'W18' },
      ],
      'ATVPDKIKX0DER',
    )
    expect(p).toHaveLength(2)
    expect(p[0].variants[0]).toMatchObject({ price: 90, qty: 7, tracked: true })
    expect(parseAmazonStockId(p[0].variants[0].inventoryItemId!)).toEqual({ sku: 'W18', productType: 'HAIR_EXTENSION' })
    expect(p[1].variants[0].inventoryItemId).toBeNull()
  })

  it('pages orders by lastUpdatedAfter and sets stock with a listings patch', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      if (url.includes('/auth/o2/token')) return json({ access_token: 'tok', expires_in: 3600 })
      if (url.includes('/orders/2026-01-01/orders')) return json({ orders: [{ orderId: '1', fulfillment: { fulfillmentStatus: 'UNSHIPPED' } }], pagination: { nextToken: 'n2' } })
      if (init.method === 'PATCH') return json({ sku: 'W18', status: 'ACCEPTED', issues: [] })
      return json({})
    })
    const a = amazonAdapter(creds({ refreshToken: 'Atzr|adapter' }), f)
    const page = await a.ordersPage('2026-12-01T00:00:00Z', null)
    expect(page.next).toBe('n2')
    const ordersUrl = calls.find((c) => c.url.includes('/orders/'))!.url
    expect(ordersUrl.startsWith('https://sellingpartnerapi-na.amazon.com/orders/2026-01-01/orders?')).toBe(true)
    expect(ordersUrl).toContain('lastUpdatedAfter=2026-12-01')
    const res = await a.setStock([{ inventoryItemId: JSON.stringify(['W18', 'HAIR_EXTENSION']), revision: null, quantity: 4.7 }])
    expect(res[0].ok).toBe(true)
    const patch = calls.find((c) => c.init.method === 'PATCH')!
    expect(patch.url).toContain('/listings/2021-08-01/items/A1SELLER/W18?marketplaceIds=ATVPDKIKX0DER')
    expect(JSON.parse(String(patch.init.body)).patches[0].value[0]).toEqual({ fulfillment_channel_code: 'DEFAULT', quantity: 4 })
  })
})
