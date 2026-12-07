import { describe, expect, it } from 'vitest'
import { MODULES, cleanMenuPrefs, groupedModules, isShown, setShown, visibleModules } from './modules'

const byId = (id: string) => MODULES.find((m) => m.id === id)!

describe('menu sections', () => {
  it('has unique ids and hrefs', () => {
    expect(new Set(MODULES.map((m) => m.id)).size).toBe(MODULES.length)
    expect(new Set(MODULES.map((m) => m.href)).size).toBe(MODULES.length)
  })
  it('hides little-used sections by default and keeps the core ones', () => {
    const ids = visibleModules({}).map((m) => m.id)
    expect(ids).toContain('leads')
    expect(ids).toContain('inbox')
    expect(groupedModules({}).map((g) => g.id)).toEqual(['today', 'sell', 'marketing', 'stock', 'money'])
  })
  it('turns sections on and off both ways', () => {
    const p = setShown({}, 'broadcasts', false)
    expect(isShown(byId('broadcasts'), p)).toBe(false)
    expect(p).toEqual({ hidden: ['broadcasts'], shown: [] })
  })
  it('never hides core sections', () => {
    expect(isShown(byId('inbox'), { hidden: ['inbox'] })).toBe(true)
    expect(setShown({}, 'inbox', false)).toEqual({})
    expect(cleanMenuPrefs({ hidden: ['inbox', 'brief', 'nope', 5] })).toEqual({ hidden: ['brief'], shown: [] })
    expect(cleanMenuPrefs(null)).toEqual({ hidden: [], shown: [] })
  })
})
