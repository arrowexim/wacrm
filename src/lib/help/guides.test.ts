import { describe, expect, it } from 'vitest'
import { GUIDES, TOUR } from './guides'
import { MODULES } from '@/lib/navigation/modules'

describe('help guides', () => {
  it('cover every page in the menu, plus Settings', () => {
    const ids = new Set(GUIDES.map((g) => g.id))
    const missing = MODULES.filter((m) => !ids.has(m.id)).map((m) => m.id)
    expect(missing).toEqual([])
    expect(ids.has('settings')).toBe(true)
  })
  it('each have a purpose, steps and options', () => {
    for (const g of GUIDES) {
      expect(g.purpose.length, g.id).toBeGreaterThan(20)
      expect(g.steps.length, g.id).toBeGreaterThan(0)
      expect(g.options.length, g.id).toBeGreaterThan(0)
      expect(g.href.startsWith('/'), g.id).toBe(true)
    }
  })
  it('has a short tour', () => {
    expect(TOUR.length).toBeGreaterThanOrEqual(3)
    expect(TOUR.length).toBeLessThanOrEqual(6)
  })
})
