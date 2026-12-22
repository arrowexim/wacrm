import fs from 'node:fs'
import { describe, expect, it } from 'vitest'
import { PREMIUM_IDS, photoFolder } from '@/lib/site/premium'
import { SAMPLE_NOTE, isSampleKey, sampleProducts, sampleTheme } from './sample-products'

describe('theme sample products', () => {
  it('every theme gives marked, priced samples with a photo', () => {
    for (const id of PREMIUM_IDS) {
      const list = sampleProducts(id)
      expect(list.length).toBeGreaterThan(0)
      for (const p of list) {
        expect(isSampleKey(p.key)).toBe(true)
        expect(p.description.endsWith(SAMPLE_NOTE)).toBe(true)
        expect(p.image).toMatch(new RegExp(`/themes/${photoFolder(id, 'p1')}/p\\d+\\.jpg$`))
        expect(p.price).toBeGreaterThan(0)
        expect(p.options.length).toBeGreaterThan(0)
        expect(fs.existsSync('public' + new URL(p.image).pathname)).toBe(true)
      }
      expect(new Set(list.map((p) => p.key)).size).toBe(list.length)
    }
  })
  it('picks the asked theme, else the store theme, else a default', () => {
    expect(sampleTheme('hearth', 'ember')).toBe('hearth')
    expect(sampleTheme('nope', 'ember')).toBe('ember')
    expect(PREMIUM_IDS).toContain(sampleTheme(undefined, 'nope'))
  })
  it('only sample keys count as samples', () => {
    expect(isSampleKey('hair:straight:20')).toBe(false)
    expect(isSampleKey(null)).toBe(false)
  })
})
