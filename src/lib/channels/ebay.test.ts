import { describe, expect, it, vi } from 'vitest'
import { ebayAdapter, ebayToken, mapEbayInventory, mapEbayOrder } from './ebay'
import { isSale } from './types'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const creds = (refreshToken = 'v^1.1#r') => ({ clientId: 'ArrowExi-app-PRD-1', clientSecret: 'PRD-secret', refreshToken })

describe('eBay', () => {
  it('swaps the refresh token for an access token once', async () => {
    const f = vi.fn().mockImplementation(async () => json({ access_token: 'v^1.1#a', expires_in: 7200 }))
    const c = creds('v^1.1#once')
    expect(await ebayToken(c, f)).toBe('v^1.1#a')
    expect(await ebayToken(c, f)).toBe('v^1.1#a')
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://api.ebay.com/identity/v1/oauth2/token')
    expect(String(init.body)).toContain('grant_type=refresh_token')
    expect(init.headers.Authorization.startsWith('Basic ')).toBe(true)
  })

  it('explains refused keys', async () => {
    const f = vi.fn().mockImplementation(async () => json({ error: 'invalid_grant' }, 400))
    await expect(ebayToken(creds('v^1.1#bad'), f)).rejects.toThrow(/did not accept/)
  })

  it('maps paid, unpaid and cancelled orders', () => {
    const base = {
      creationDate: '2026-12-01T10:00:00.000Z',
      lastModifiedDate: '2026-12-02T10:00:00.000Z',
      pricingSummary: { total: { value: '190.00', currency: 'USD' } },
      fulfillmentStartInstructions: [{ shippingStep: { shipTo: { fullName: 'Ana Lee', contactAddress: { countryCode: 'us' } } } }],
      lineItems: [{ sku: 'W18', title: 'Wavy 18"', quantity: 2, lineItemCost: { value: '180.00', currency: 'USD' } }],
    }
    const paid = mapEbayOrder({ ...base, orderId: '1', orderPaymentStatus: 'PAID', orderFulfillmentStatus: 'FULFILLED', cancelStatus: { cancelState: 'NONE_REQUESTED' } })
    expect(paid).toMatchObject({ status: 'APPROVED', payment_status: 'PAID', fulfillment_status: 'FULFILLED', total: 190, country: 'US', buyer_name: 'Ana Lee' })
    expect(paid.items[0]).toMatchObject({ sku: 'W18', qty: 2, price: 90 })
    expect(isSale(paid)).toBe(true)
    expect(isSale(mapEbayOrder({ ...base, orderId: '2', orderPaymentStatus: 'PENDING' }))).toBe(false)
    expect(isSale(mapEbayOrder({ ...base, orderId: '3', orderPaymentStatus: 'PAID', cancelStatus: { cancelState: 'CANCELED' } }))).toBe(false)
  })

  it('imports inventory items', () => {
    const p = mapEbayInventory([{ sku: 'W18', product: { title: 'Wavy 18"', imageUrls: ['https://i.ebayimg.com/x.jpg'] }, availability: { shipToLocationAvailability: { quantity: 5 } } }, { sku: 'W18' }])
    expect(p).toHaveLength(1)
    expect(p[0]).toMatchObject({ name: 'Wavy 18"', imageUrl: 'https://i.ebayimg.com/x.jpg' })
    expect(p[0].variants[0]).toMatchObject({ inventoryItemId: 'W18', qty: 5 })
  })

  it('pages orders by offset and sets stock in batches', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      if (url.includes('/oauth2/token')) return json({ access_token: 'tok', expires_in: 7200 })
      if (url.includes('/sell/fulfillment/v1/order')) return json({ orders: [{ orderId: '1' }, { orderId: '2' }], total: 5 })
      if (url.includes('bulk_update_price_quantity')) return json({ responses: [{ sku: 'W18', statusCode: 200 }, { sku: 'X', statusCode: 400, errors: [{ message: 'No offer' }] }] }, 207)
      return json({})
    })
    const a = ebayAdapter(creds('v^1.1#adapter'), f)
    const page = await a.ordersPage('2026-12-01T00:00:00Z', '2')
    expect(page.next).toBe('4')
    expect(decodeURIComponent(calls.find((c) => c.url.includes('/order?'))!.url)).toContain('lastmodifieddate:[2026-12-01T00:00:00.000Z..]')
    const res = await a.setStock([
      { inventoryItemId: 'W18', revision: null, quantity: 3 },
      { inventoryItemId: 'X', revision: null, quantity: 1 },
    ])
    expect(res).toEqual([{ id: 'W18', ok: true }, { id: 'X', ok: false, error: 'No offer' }])
  })
})
