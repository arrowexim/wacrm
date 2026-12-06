import { describe, expect, it, vi } from 'vitest'
import {
  bulkSetStock,
  explainWixError,
  groupV3,
  isSale,
  listInventoryV3,
  mapOrder,
  searchOrdersPage,
  variantLabel,
  wixCall,
  wixQty,
  type WixOrder,
} from './wix'

const creds = { apiKey: 'KEY', siteId: 'SITE' }
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })

describe('wixCall', () => {
  it('sends the key and site id', async () => {
    const f = vi.fn().mockResolvedValue(json({ catalogVersion: 'V3_CATALOG' }))
    await wixCall(creds, 'GET', '/stores/v3/provision/version', undefined, f)
    const [url, init] = f.mock.calls[0]
    expect(url).toBe('https://www.wixapis.com/stores/v3/provision/version')
    expect(init.headers.Authorization).toBe('KEY')
    expect(init.headers['wix-site-id']).toBe('SITE')
  })
  it('explains auth errors in plain words', async () => {
    const f = vi.fn().mockResolvedValue(json({ message: 'nope' }, 403))
    await expect(wixCall(creds, 'GET', '/x', undefined, f)).rejects.toThrow(/permission/)
    expect(explainWixError(401, '')).toMatch(/API key/)
  })
})

describe('paging', () => {
  it('follows inventory cursors until none is given', async () => {
    const f = vi
      .fn()
      .mockResolvedValueOnce(json({ inventoryItems: [{ id: 'a', productId: 'p', variantId: 'v' }], pagingMetadata: { cursors: { next: 'c1' } } }))
      .mockResolvedValueOnce(json({ inventoryItems: [{ id: 'b', productId: 'p', variantId: 'w' }], pagingMetadata: { cursors: {} } }))
    const items = await listInventoryV3(creds, f)
    expect(items.map((i) => i.id)).toEqual(['a', 'b'])
    expect(JSON.parse(f.mock.calls[1][1].body).query.cursorPaging.cursor).toBe('c1')
  })
  it('asks for orders updated after a date, oldest first, then by cursor only', async () => {
    const f = vi.fn().mockImplementation(async () => json({ orders: [], metadata: { hasNext: true, cursors: { next: 'n' } } }))
    const r = await searchOrdersPage(creds, '2026-12-01T00:00:00Z', null, f)
    expect(r.next).toBe('n')
    const body = JSON.parse(f.mock.calls[0][1].body)
    expect(body.search.filter.updatedDate.$gt).toBe('2026-12-01T00:00:00Z')
    expect(body.search.sort[0]).toEqual({ fieldName: 'updatedDate', order: 'ASC' })
    await searchOrdersPage(creds, 'x', 'n', f)
    expect(JSON.parse(f.mock.calls[1][1].body)).toEqual({ search: { cursorPaging: { limit: 100, cursor: 'n' } } })
  })
})

describe('groupV3', () => {
  const variants = [
    {
      variantId: 'v1',
      sku: 'HD7',
      optionChoices: [{ optionChoiceNames: { optionName: 'Size', choiceName: '22 Inch' } }],
      price: { actualPrice: { amount: '113.00' } },
      media: { image: { url: 'https://img/1.jpg' } },
      productData: { productId: 'p1', name: 'Lace Closure' },
    },
    {
      variantId: 'v2',
      optionChoices: [{ optionChoiceNames: { optionName: 'Size', choiceName: '24 Inch' } }],
      price: { actualPrice: { amount: '122' } },
      productData: { productId: 'p1', name: 'Lace Closure' },
    },
    { variantId: 'v3', productData: { productId: 'p2', name: 'Kit' } },
  ]
  const inv = [
    { id: 'i1', revision: '4', productId: 'p1', variantId: 'v1', trackQuantity: true, quantity: 7 },
    { id: 'i2', productId: 'p1', variantId: 'v2', trackQuantity: false, inStock: true },
  ]
  it('groups by product with option names, prices and stock', () => {
    const g = groupV3(variants, inv)
    expect(g).toHaveLength(2)
    expect(g[0]).toMatchObject({ externalProductId: 'p1', name: 'Lace Closure', optionName: 'Size', imageUrl: 'https://img/1.jpg' })
    expect(g[0].variants[0]).toMatchObject({ name: '22 Inch', sku: 'HD7', price: 113, inventoryItemId: 'i1', revision: '4', tracked: true, qty: 7 })
    expect(g[0].variants[1]).toMatchObject({ name: '24 Inch', tracked: false, qty: null })
    expect(g[1].variants[0]).toMatchObject({ name: 'Default', inventoryItemId: null, tracked: null })
  })
  it('keeps option names unique within a product', () => {
    const dup = [variants[0], { ...variants[0], variantId: 'v9' }]
    expect(groupV3(dup, []).at(0)!.variants.map((v) => v.name)).toEqual(['22 Inch', '22 Inch (2)'])
  })
  it('labels multi-option variants', () => {
    expect(
      variantLabel({ optionChoices: [{ optionChoiceNames: { choiceName: 'Red' } }, { optionChoiceNames: { choiceName: 'L' } }] }),
    ).toBe('Red / L')
  })
})

describe('mapOrder', () => {
  const o: WixOrder = {
    id: 'o1',
    number: '11188',
    status: 'APPROVED',
    paymentStatus: 'PAID',
    fulfillmentStatus: 'NOT_FULFILLED',
    currency: 'USD',
    purchasedDate: '2026-12-05T19:00:25Z',
    updatedDate: '2026-12-05T19:15:18Z',
    priceSummary: { total: { amount: '131.44' } },
    buyerInfo: { email: 'b@x.com' },
    billingInfo: { address: { country: 'US' }, contactDetails: { firstName: 'Micael', lastName: 'Harris', phone: '+15028850055' } },
    lineItems: [
      {
        productName: { original: 'Single Donor Hair' },
        catalogReference: { catalogItemId: 'p1', options: { variantId: 'v1' } },
        quantity: 2,
        price: { amount: '95.00' },
        physicalProperties: { sku: 'BBWB08' },
        descriptionLines: [{ plainText: { original: '24 Inch' } }],
      },
    ],
  }
  it('keeps buyer, totals and line items', () => {
    const m = mapOrder(o)
    expect(m).toMatchObject({ number: '11188', total: 131.44, buyer_name: 'Micael Harris', buyer_phone: '+15028850055', country: 'US' })
    expect(m.items[0]).toEqual({
      external_product_id: 'p1',
      external_variant_id: 'v1',
      name: 'Single Donor Hair',
      option: '24 Inch',
      sku: 'BBWB08',
      qty: 2,
      price: 95,
    })
    expect(isSale(m)).toBe(true)
  })
  it('does not count unpaid or cancelled orders as sales', () => {
    expect(isSale({ status: 'APPROVED', payment_status: 'NOT_PAID' })).toBe(false)
    expect(isSale({ status: 'CANCELED', payment_status: 'PAID' })).toBe(false)
  })
})

describe('stock to Wix', () => {
  it('sends whole, non-negative units', () => {
    expect(wixQty(3.7)).toBe(3)
    expect(wixQty(-2)).toBe(0)
  })
  it('reports per-item results', async () => {
    const f = vi.fn().mockResolvedValue(
      json({
        results: [
          { item: { id: 'i1', revision: '5' }, itemMetadata: { success: true } },
          { itemMetadata: { id: 'i2', success: false, error: { code: 'INVALID_REVISION' } } },
        ],
      }),
    )
    const r = await bulkSetStock(creds, [{ id: 'i1', revision: '4', quantity: 3 }, { id: 'i2', quantity: 0 }], f)
    expect(r).toEqual([
      { id: 'i1', ok: true, revision: '5', error: undefined },
      { id: 'i2', ok: false, revision: undefined, error: 'INVALID_REVISION' },
    ])
    const body = JSON.parse(f.mock.calls[0][1].body)
    expect(body.inventoryItems[0]).toEqual({ inventoryItem: { id: 'i1', revision: '4', quantity: 3 } })
    expect(body.reason).toBe('MANUAL')
  })
})
