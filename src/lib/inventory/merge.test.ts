import { describe, expect, it } from 'vitest'
import { planMerge } from './merge'
import { normName } from './names'

describe('merge duplicates', () => {
  it('groups by loose name and keeps your own product', () => {
    const g = planMerge([
      { id: 'a', name: 'Raw Wavy Hair 20"', external_key: 'ebay:1:9', created_at: '2026-01-01', active: true, category: 'eBay store' },
      { id: 'b', name: 'raw wavy hair 20', external_key: null, created_at: '2026-02-01', active: true, category: null },
      { id: 'c', name: 'Raw  Wavy Hair 20″', external_key: 'etsy:1:2', created_at: '2026-01-05', active: true, category: 'Etsy store' },
      { id: 'd', name: 'Other', external_key: null, created_at: '2026-01-01', active: true, category: null },
      { id: 'e', name: 'Other', external_key: null, created_at: '2026-01-02', active: false, category: null },
    ])
    expect(g).toHaveLength(1)
    expect(g[0].keep.id).toBe('b')
    expect(g[0].merge.map((m) => m.id)).toEqual(['a', 'c'])
  })
  it('normalises names', () => {
    expect(normName('  Body-Wave  Bundle! ')).toBe('body wave bundle')
  })
})
