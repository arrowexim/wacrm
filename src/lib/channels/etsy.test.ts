import { describe, expect, it, vi } from 'vitest'
import { etsyAdapter, etsyAuthorizeUrl, etsyInventoryUpdate, etsyPkce, etsyToken, mapEtsyListings, mapEtsyReceipt } from './etsy'
import { isSale } from './types'
import { createHash } from 'node:crypto'

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
const creds = (shopId: string) => ({ keystring: 'ks123', secret: 'sh456', refreshToken: '1.refresh-old', shopId })

describe('Etsy', () => {
  it('builds a PKCE sign-in link', () => {
    const p = etsyPkce()
    expect(createHash('sha256').update(p.verifier).digest('base64url')).toBe(p.challenge)
    const url = new URL(etsyAuthorizeUrl('ks123', 'https://crm.example.com/api/channels/etsy/callback', p.challenge, p.state))
    expect(url.origin + url.pathname).toBe('https://www.etsy.com/oauth/connect')
    expect(url.searchParams.get('code_challenge_method')).toBe('S256')
    expect(url.searchParams.get('scope')).toContain('transactions_r')
  })

  it('renews access and hands back the new refresh token', async () => {
    const f = vi.fn().mockImplementation(async () => json({ access_token: '1.access', refresh_token: '1.refresh-new', expires_in: 3600 }))
    const saved: string[] = []
    const c = creds('rotate-shop')
    expect(await etsyToken(c, (n) => void saved.push(n.refreshToken), f)).toBe('1.access')
    expect(saved).toEqual(['1.refresh-new'])
    expect(c.refreshToken).toBe('1.refresh-new')
    await etsyToken(c, undefined, f)
    expect(f).toHaveBeenCalledTimes(1)
  })

  it('maps receipts', () => {
    const r = {
      receipt_id: 9,
      name: 'Ana Lee',
      buyer_email: 'ana@example.com',
      status: 'paid',
      is_paid: true,
      is_shipped: false,
      country_iso: 'us',
      create_timestamp: 1764590400,
      updated_timestamp: 1764676800,
      grandtotal: { amount: 19000, divisor: 100, currency_code: 'USD' },
      transactions: [{ listing_id: 11, product_id: 22, sku: 'W18', title: 'Wavy', quantity: 2, price: { amount: 9000, divisor: 100, currency_code: 'USD' } }],
    }
    const m = mapEtsyReceipt(r)
    expect(m).toMatchObject({ external_id: '9', payment_status: 'PAID', total: 190, country: 'US', fulfillment_status: 'NOT_FULFILLED' })
    expect(m.items[0]).toMatchObject({ external_product_id: '11', external_variant_id: '22', qty: 2, price: 90 })
    expect(isSale(m)).toBe(true)
    expect(isSale(mapEtsyReceipt({ ...r, status: 'canceled' }))).toBe(false)
  })

  it('imports each variation and rebuilds inventory for a stock update', () => {
    const inv = {
      products: [
        { product_id: 22, sku: 'W18', property_values: [{ property_id: 513, property_name: 'Length', scale_id: null, scale_name: null, value_ids: [1], values: ['18"'] }], offerings: [{ offering_id: 5, price: { amount: 9000, divisor: 100 }, quantity: 4, is_enabled: true, readiness_state_id: 77 }] },
        { product_id: 23, sku: 'W20', property_values: [{ property_id: 513, property_name: 'Length', value_ids: [2], values: ['20"'] }], offerings: [{ offering_id: 6, price: { amount: 9500, divisor: 100 }, quantity: 2, is_enabled: true }] },
      ],
      price_on_property: [513],
      quantity_on_property: [513],
      sku_on_property: [513],
    }
    const p = mapEtsyListings([{ listing_id: 11, title: 'Wavy bundle', inventory: inv }])
    expect(p[0].optionName).toBe('Length')
    expect(p[0].variants.map((v) => [v.name, v.inventoryItemId, v.price, v.qty])).toEqual([
      ['18"', '11:22', 90, 4],
      ['20"', '11:23', 95, 2],
    ])
    const body = etsyInventoryUpdate(inv, new Map([['22', 9]]))
    expect(body.products[0].offerings[0]).toEqual({ price: 90, quantity: 9, is_enabled: true, readiness_state_id: 77 })
    expect(body.products[1].offerings[0]).toEqual({ price: 95, quantity: 2, is_enabled: true })
    expect(JSON.stringify(body)).not.toContain('offering_id')
    expect(JSON.stringify(body)).not.toContain('scale_name')
  })

  it('sets stock with one read and one write per listing', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const f = vi.fn().mockImplementation(async (url: string, init: RequestInit) => {
      calls.push({ url, init })
      if (url.includes('/oauth/token')) return json({ access_token: 'a', refresh_token: '1.refresh-old', expires_in: 3600 })
      if (url.endsWith('/inventory') && init.method === 'GET') return json({ products: [{ product_id: 22, sku: 'W18', property_values: [], offerings: [{ price: { amount: 100, divisor: 1 }, quantity: 1, is_enabled: true }] }] })
      return json({})
    })
    const res = await etsyAdapter(creds('stock-shop'), undefined, f).setStock([{ inventoryItemId: '11:22', revision: null, quantity: 3 }])
    expect(res).toEqual([{ id: '11:22', ok: true }])
    const put = calls.find((c) => c.init.method === 'PUT')!
    expect(put.url).toBe('https://api.etsy.com/v3/application/listings/11/inventory')
    expect((put.init.headers as Record<string, string>)['x-api-key']).toBe('ks123:sh456')
    expect(JSON.parse(String(put.init.body)).products[0].offerings[0].quantity).toBe(3)
  })
})
