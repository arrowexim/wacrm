import { describe, expect, it, vi } from 'vitest'
import { mapWalmartItems, mapWalmartOrder, walmartAdapter, walmartDate, walmartToken } from './walmart'
import { isSale } from './types'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

const line = (over: Record<string, unknown> = {}) => ({
  lineNumber: '1',
  item: { productName: 'Raw Indian Wavy Bundle 18"', sku: 'RW-18' },
  charges: {
    charge: [
      { chargeType: 'PRODUCT', chargeAmount: { currency: 'USD', amount: 170 }, tax: { taxAmount: { currency: 'USD', amount: 10 } } },
      { chargeType: 'SHIPPING', chargeAmount: { currency: 'USD', amount: 20 }, tax: null },
    ],
  },
  orderLineQuantity: { unitOfMeasurement: 'EACH', amount: '2' },
  orderLineStatuses: { orderLineStatus: [{ status: 'Created', statusQuantity: { amount: '2' } }] },
  ...over,
})

describe('Walmart', () => {
  it('swaps Client ID and Secret for a token once', async () => {
    const f = vi.fn().mockImplementation(async () => json({ access_token: 'wm-tok', token_type: 'Bearer', expires_in: 900 }))
    const creds = { clientId: 'cid-token-test', clientSecret: 'sec' }
    expect(await walmartToken(creds, f)).toBe('wm-tok')
    expect(await walmartToken(creds, f)).toBe('wm-tok')
    expect(f).toHaveBeenCalledTimes(1)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://marketplace.walmartapis.com/v3/token')
    expect(String(init.body)).toBe('grant_type=client_credentials')
    expect(init.headers['WM_SVC.NAME']).toBe('Walmart Marketplace')
  })

  it('explains a refused key', async () => {
    const f = vi.fn().mockImplementation(async () => json({ error: 'invalid_client' }, 401))
    await expect(walmartToken({ clientId: 'bad-id', clientSecret: 'x' }, f)).rejects.toThrow(/did not accept/)
  })

  it('maps a paid order with tax and shipping', () => {
    const m = mapWalmartOrder({
      purchaseOrderId: 'PO1',
      customerOrderId: 'C100',
      customerEmailId: 'relay@relay.walmart.com',
      orderDate: Date.UTC(2026, 11, 1),
      shippingInfo: { phone: '2672066944', postalAddress: { name: 'Ana Lee', country: 'USA' } },
      orderLines: { orderLine: [line()] },
    })
    expect(m).toMatchObject({
      external_id: 'PO1',
      number: 'C100',
      status: 'APPROVED',
      payment_status: 'PAID',
      fulfillment_status: 'NOT_FULFILLED',
      total: 200,
      currency: 'USD',
      buyer_name: 'Ana Lee',
      country: 'US',
      ordered_at: '2026-12-01T00:00:00.000Z',
    })
    expect(m.items).toEqual([
      { external_product_id: 'RW-18', external_variant_id: 'RW-18', name: 'Raw Indian Wavy Bundle 18"', option: null, sku: 'RW-18', qty: 2, price: 85 },
    ])
    expect(isSale(m)).toBe(true)
  })

  it('leaves cancelled units out and marks shipped orders', () => {
    const part = mapWalmartOrder({
      purchaseOrderId: 'PO2',
      orderLines: {
        orderLine: [
          line({
            orderLineStatuses: {
              orderLineStatus: [
                { status: 'Cancelled', statusQuantity: { amount: '1' } },
                { status: 'Shipped', statusQuantity: { amount: '1' } },
              ],
            },
          }),
        ],
      },
    })
    expect(part.items[0].qty).toBe(1)
    expect(part.total).toBe(100)
    expect(part.fulfillment_status).toBe('FULFILLED')

    const gone = mapWalmartOrder({
      purchaseOrderId: 'PO3',
      orderLines: { orderLine: [line({ orderLineStatuses: { orderLineStatus: [{ status: 'Cancelled', statusQuantity: { amount: '2' } }] } })] },
    })
    expect(gone.status).toBe('CANCELED')
    expect(gone.items).toEqual([])
    expect(isSale(gone)).toBe(false)
  })

  it('maps each active SKU to one product', () => {
    const out = mapWalmartItems([
      { sku: 'A', productName: 'Wig 12"', price: { currency: 'USD', amount: 120 }, lifecycleStatus: 'ACTIVE' },
      { sku: 'A', productName: 'dup' },
      { sku: 'B', productName: 'Old', lifecycleStatus: 'RETIRED' },
    ])
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ externalProductId: 'A', name: 'Wig 12"' })
    expect(out[0].variants[0]).toMatchObject({ sku: 'A', price: 120, inventoryItemId: 'A', tracked: null, qty: null })
  })

  it('formats dates without milliseconds', () => {
    expect(walmartDate('2026-12-01T10:00:00.123Z')).toBe('2026-12-01T10:00:00Z')
  })

  it('pages orders with the cursor and sets stock per SKU', async () => {
    const calls: string[] = []
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      calls.push(`${init.method} ${url}`)
      if (url.endsWith('/v3/token')) return json({ access_token: 't', expires_in: 900 })
      if (url.includes('/v3/orders')) {
        return json({
          list: {
            meta: { nextCursor: url.includes('soIndex') ? null : '?limit=200&hasMoreElements=true&soIndex=2' },
            elements: { order: [{ purchaseOrderId: url.includes('soIndex') ? 'P2' : 'P1', orderDate: 1, orderLines: { orderLine: [line()] } }] },
          },
        })
      }
      if (url.includes('/v3/inventory')) {
        const body = JSON.parse(String(init.body))
        if (body.sku === 'BAD') return json({ errors: [] }, 400)
        expect(body).toEqual({ sku: 'RW-18', quantity: { unit: 'EACH', amount: 3 } })
        return json(body)
      }
      return json({})
    })
    const a = walmartAdapter({ clientId: 'cid-adapter-test', clientSecret: 's' }, f)
    const p1 = await a.ordersPage('2026-12-01T00:00:00.000Z', null)
    expect(p1.orders[0].external_id).toBe('P1')
    expect(calls.some((c) => c.includes('lastModifiedStartDate=2026-12-01T00%3A00%3A00Z'))).toBe(true)
    const p2 = await a.ordersPage('2026-12-01T00:00:00.000Z', p1.next)
    expect(p2.orders[0].external_id).toBe('P2')
    expect(p2.next).toBeNull()
    const res = await a.setStock([
      { inventoryItemId: 'RW-18', revision: null, quantity: 3.7 },
      { inventoryItemId: 'BAD', revision: null, quantity: 1 },
    ])
    expect(res).toEqual([
      { id: 'RW-18', ok: true },
      { id: 'BAD', ok: false, error: 'Walmart error 400.' },
    ])
  })
})
