import { describe, expect, it } from 'vitest'
import { defaultDoc } from './doc'
import { cleanContent } from './content'
import { batches, cleanMarkets, collectStrings, formatMoney, parseTranslations, translateContent, translateDoc, translator, UI_STRINGS } from './markets'

describe('cleanMarkets', () => {
  it('keeps only known languages and currencies with sane rates', () => {
    const m = cleanMarkets({
      languages: ['fr', 'xx', 'fr', 'ar'],
      translations: { fr: { Hello: 'Bonjour', '': 'x', Empty: ' ' }, de: { Hi: 'Hallo' } },
      currencies: [{ code: 'eur', rate: 0.92 }, { code: 'EUR', rate: 1 }, { code: 'BTC', rate: 1 }, { code: 'GBP', rate: -1 }, { code: 'NGN', rate: '1500' }],
    })
    expect(m.languages).toEqual(['fr', 'ar'])
    expect(m.translations).toEqual({ fr: { Hello: 'Bonjour' } })
    expect(m.currencies).toEqual([{ code: 'EUR', rate: 0.92 }, { code: 'NGN', rate: 1500 }])
  })
  it('survives in store content', () => {
    const c = cleanContent({ markets: { languages: ['es'], currencies: [{ code: 'EUR', rate: 0.9 }] } })
    expect(c.markets.languages).toEqual(['es'])
    expect(cleanContent(null).markets).toEqual({ languages: [], translations: {}, currencies: [] })
  })
})

describe('collectStrings and translating', () => {
  it('collects visible text, skips links and numbers, includes the fixed words', () => {
    const doc = defaultDoc({ title: 'ARROW EXIM' })
    const content = cleanContent({ pages: [{ title: 'Shipping', body: 'We ship worldwide.' }] })
    const all = collectStrings(doc, content, { products: [{ name: 'Wavy bundle', description: '' }], collections: [{ name: 'Bundles' }] })
    expect(all).toContain('Shipping')
    expect(all).toContain('We ship worldwide.')
    expect(all).toContain('Wavy bundle')
    expect(all).toContain('Bundles')
    expect(all).toContain('Shop all')
    for (const u of UI_STRINGS) expect(all).toContain(u)
    expect(all.some((t) => t.startsWith('/') || /^\d+$/.test(t))).toBe(false)
  })
  it('translates the theme and content without touching links or other fields', () => {
    const doc = defaultDoc()
    const content = cleanContent(null)
    const tr = translator({ 'Shop all': 'Tout voir' })
    const c2 = translateContent(content, tr)
    expect(c2.menus.main.find((m) => m.link === '/collections/all')?.label).toBe('Tout voir')
    const d2 = translateDoc(doc, translator({}))
    expect(JSON.stringify(d2)).toBe(JSON.stringify(doc))
    expect(tr('  Shop all  ')).toBe('Tout voir')
    expect(tr('Unknown')).toBe('Unknown')
  })
})

describe('money', () => {
  it('shows dollars, or an approximate local price', () => {
    expect(formatMoney(65, null)).toBe('$65')
    expect(formatMoney(82.5, null)).toBe('$82.50')
    const eur = formatMoney(100, { code: 'EUR', rate: 0.92 }, 'en-US')
    expect(eur.startsWith('≈')).toBe(true)
    expect(eur).toContain('92')
  })
})

describe('AI batches', () => {
  it('splits into batches and reads answers of the right length', () => {
    const b = batches(['a'.repeat(3000), 'b'.repeat(1000), 'c'], 3500)
    expect(b.map((x) => x.length)).toEqual([1, 2])
    expect(parseTranslations('Here: ["x","y"]', 2)).toEqual(['x', 'y'])
    expect(parseTranslations('["x"]', 2)).toBeNull()
  })
})

import { storeRates, usdPrice } from './markets'
describe('product prices in other currencies', () => {
  const rates = storeRates({ markets: { currencies: [{ code: 'inr', rate: 83 }, { code: 'EUR', rate: 0 }, { code: 'GBP', rate: 1 }] } })
  it('converts with the store rate and never sells the bare number as dollars', () => {
    expect(usdPrice(499, 'INR', rates)).toBe(6.01)
    expect(usdPrice(24.5, 'USD', rates)).toBe(24.5)
    expect(usdPrice(24.5, null, rates)).toBe(24.5)
    expect(usdPrice(499, 'EUR', rates)).toBeNull()
    // 1 is where a new currency starts: not set, so never used.
    expect(rates.map((r) => r.code)).toEqual(['INR'])
    expect(usdPrice(499, 'INR', [])).toBeNull()
    expect(usdPrice(0, 'USD', rates)).toBeNull()
  })
})
