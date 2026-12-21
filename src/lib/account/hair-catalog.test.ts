// ARROW EXIM's built-in hair catalogue must never reach another business.
import { describe, expect, it } from 'vitest'
import { usesHairCatalog } from './hair-catalog'
import { mergeBotPhotos } from '@/lib/share'
import { basketToOrder, CheckoutError } from '@/lib/store/checkout'
import { buildSystemPrompt } from '@/lib/ai/defaults'
import { isShown, MODULES } from '@/lib/navigation/modules'

const db = (row: unknown, error: { message: string } | null = null) =>
  ({ from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: row, error }) }) }) }) }) as never

describe('usesHairCatalog', () => {
  it('is true only for the flagged account', async () => {
    expect(await usesHairCatalog(db({ hair_catalog: true }), 'acc-hair-1')).toBe(true)
    expect(await usesHairCatalog(db({ hair_catalog: false }), 'acc-other-1')).toBe(false)
    expect(await usesHairCatalog(db(null), 'acc-other-2')).toBe(false)
    expect(await usesHairCatalog(db(null), null)).toBe(false)
  })
  it('keeps the old behaviour only while the column does not exist yet', async () => {
    expect(await usesHairCatalog(db(null, { message: 'column accounts.hair_catalog does not exist' }), 'acc-pre-119')).toBe(true)
    expect(await usesHairCatalog(db(null, { message: 'network down' }), 'acc-net')).toBe(false)
  })
})

describe('another business', () => {
  it('gets none of the built-in bot photos', () => {
    expect(mergeBotPhotos([{ key: 'straight', image_url: 'https://x/a.jpg', caption: null, page_url: null }], false)).toEqual({})
    expect(Object.keys(mergeBotPhotos(null, true)).length).toBeGreaterThan(0)
  })
  it('cannot check out ARROW EXIM price-list or sample-kit lines', () => {
    expect(() => basketToOrder([{ key: 'straight_1b:16', qty: 1 }], 'express', { hair: false })).toThrow(CheckoutError)
    expect(() => basketToOrder([{ key: 'sample_kit', qty: 1 }], 'express', { hair: false })).toThrow(CheckoutError)
    expect(basketToOrder([{ key: 'cat:00000000-0000-0000-0000-000000000001', qty: 2 }], 'express', { hair: false }).items).toHaveLength(1)
  })
  it("gets a bot that never quotes ARROW EXIM's shipping or asks for length and texture", () => {
    const p = buildSystemPrompt({ userPrompt: null, mode: 'auto_reply' })
    expect(p).not.toMatch(/USD 59|DHL|length and texture|3-4 working days/)
    expect(buildSystemPrompt({ userPrompt: null, mode: 'auto_reply', hairCatalog: true })).toMatch(/USD 59/)
  })
  it('does not see Export & quotes in the menu, even if turned on', () => {
    const exp = MODULES.find((m) => m.id === 'export')!
    expect(isShown(exp, { shown: ['export'] })).toBe(false)
    expect(isShown(exp, { hair: true })).toBe(true)
  })
})
