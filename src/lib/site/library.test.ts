import { describe, expect, it } from 'vitest'
import { defaultDoc } from './doc'
import { cleanLibrary, freshDraft, MAX_DRAFTS, publish } from './library'

describe('theme library', () => {
  it('cleans entries and drops bad ids', () => {
    const d = freshDraft('maison', 'X')
    const lib = cleanLibrary([d, { id: '../x', doc: {} }, { id: 't_ok', name: '  Hi  there ', doc: null }])
    expect(lib.map((t) => t.id)).toEqual([d.id, 't_ok'])
    expect(lib[1].name).toBe('Hi there')
    expect(lib[0].doc.theme.preset).toBe('maison')
  })
  it('publishes a draft and keeps the old live theme in the library', () => {
    const live = defaultDoc()
    live.theme.name = 'Lustre'
    const d = freshDraft('wholesale')
    const r = publish(live, [d], d.id)!
    expect(r.live.theme.preset).toBe('wholesale')
    expect(r.library).toHaveLength(1)
    expect(r.library[0].name).toBe('Lustre')
    expect(r.library[0].doc.theme.preset).toBe('lustre')
    expect(publish(live, [d], 't_missing')).toBeNull()
  })
  it('caps the library', () => {
    const many = Array.from({ length: 12 }, () => freshDraft('lustre'))
    expect(cleanLibrary(many)).toHaveLength(MAX_DRAFTS)
  })
})
