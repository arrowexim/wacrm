import { describe, expect, it } from 'vitest'
import { defaultDoc } from './doc'
import { aiSystemPrompt, aiUserMessage, applyPlan, MAX_AI_OPS, parsePlan } from './ai'

const store = {
  title: 'ARROW EXIM',
  collections: [{ handle: 'raw-hair', name: 'Raw hair' }],
  products: [{ id: '11111111-1111-1111-1111-111111111111', name: 'Raw wavy bundle' }],
}

function home() {
  const doc = defaultDoc()
  return { doc, list: doc.templates.home }
}

describe('parsePlan', () => {
  it('reads JSON even with text around it', () => {
    const p = parsePlan('Sure!\n{"summary":"Done","ops":[{"op":"set"}]}\nthanks')
    expect(p?.summary).toBe('Done')
    expect(p?.ops).toHaveLength(1)
  })
  it('returns null for junk', () => {
    expect(parsePlan('no json here')).toBeNull()
    expect(parsePlan('{"summary": ""}')).toBeNull()
  })
  it('caps the number of operations', () => {
    const ops = Array.from({ length: 100 }, () => ({ op: 'theme', field: 'animations', value: true }))
    expect(parsePlan(JSON.stringify({ summary: 'x', ops }))?.ops).toHaveLength(MAX_AI_OPS)
  })
})

describe('applyPlan', () => {
  it('sets section and block fields', () => {
    const { doc, list } = home()
    const s = list.find((x) => x.blocks.some((b) => b.type === 'heading'))!
    const b = s.blocks.find((x) => x.type === 'heading')!
    const r = applyPlan(doc, 'home', [{ op: 'set', section: s.id, block: b.id, field: 'text', value: 'Raw Indian temple hair, factory direct' }], store)
    expect(r.applied).toBe(1)
    expect(r.doc.templates.home.find((x) => x.id === s.id)!.blocks.find((x) => x.id === b.id)!.settings.text).toBe('Raw Indian temple hair, factory direct')
    expect(r.touched).toEqual([s.id])
  })

  it('refuses images, bad select values, unknown products and unsafe links', () => {
    const { doc, list } = home()
    const banner = list.find((x) => x.type === 'image_banner')!
    const r = applyPlan(
      doc,
      'home',
      [
        { op: 'set', section: banner.id, field: 'image', value: 'https://evil.example/x.png' },
        { op: 'set', section: banner.id, field: 'height', value: 'Gigantic' },
        { op: 'add_section', type: 'featured_product', settings: { product: '22222222-2222-2222-2222-222222222222' } },
        { op: 'add_section', type: 'image_with_text', blocks: [{ type: 'button', settings: { link: 'javascript:alert(1)' } }] },
      ],
      store,
    )
    expect(r.doc.templates.home.find((x) => x.id === banner.id)!.settings.image).toBe(banner.settings.image)
    expect(r.skipped.length).toBe(2)
    const fp = r.doc.templates.home.find((x) => x.type === 'featured_product')!
    expect(fp.settings.product).toBe('')
    const iwt = r.doc.templates.home.filter((x) => x.type === 'image_with_text').pop()!
    for (const b of iwt.blocks) if (b.type === 'button') expect(String(b.settings.link)).not.toContain('javascript')
  })

  it('adds a section with its own blocks and lets later ops use its ref', () => {
    const { doc, list } = home()
    const first = list[0]
    const r = applyPlan(
      doc,
      'home',
      [
        { op: 'add_section', type: 'faq', after: first.id, ref: 'new1', settings: { heading: 'Questions' }, blocks: [{ type: 'question', settings: { question: 'MOQ?', answer: '1 kg' } }] },
        { op: 'set', section: 'new1', field: 'heading', value: 'Wholesale FAQ' },
      ],
      store,
    )
    expect(r.applied).toBe(2)
    const faq = r.doc.templates.home[1]
    expect(faq.type).toBe('faq')
    expect(faq.settings.heading).toBe('Wholesale FAQ')
    expect(faq.blocks).toHaveLength(1)
    expect(r.touched).toContain(faq.id)
  })

  it('never removes or hides required sections', () => {
    const doc = defaultDoc()
    const header = doc.header.find((x) => x.type === 'header')!
    const r = applyPlan(doc, 'home', [{ op: 'remove_section', section: header.id }, { op: 'show', section: header.id, on: false }], store)
    expect(r.applied).toBe(0)
    expect(r.doc.header.find((x) => x.id === header.id)?.on).toBe(true)
  })

  it('changes theme settings and colour schemes only with valid values', () => {
    const doc = defaultDoc()
    const r = applyPlan(
      doc,
      'home',
      [
        { op: 'theme', field: 'heading_font', value: 'Serif' },
        { op: 'theme', field: 'custom_css', value: 'body{}' },
        { op: 'scheme', index: 2, colors: ['#000000', '#ffffff', '#ff0000', '#ffffff', '#111111'] },
        { op: 'scheme', index: 1, colors: ['red', '#fff', '#000', '#000', '#000'] },
      ],
      store,
    )
    expect(r.doc.theme.heading_font).toBe('Serif')
    expect(r.doc.theme.custom_css).toBe(doc.theme.custom_css)
    expect(r.doc.theme.schemes[2][2]).toBe('#ff0000')
    expect(r.doc.theme.schemes[1]).toEqual(doc.theme.schemes[1])
    expect(r.applied).toBe(2)
  })

  it('does not change the input document', () => {
    const doc = defaultDoc()
    const before = JSON.stringify(doc)
    applyPlan(doc, 'home', [{ op: 'theme', field: 'animations', value: !doc.theme.animations }], store)
    expect(JSON.stringify(doc)).toBe(before)
  })
})

describe('prompt', () => {
  it('describes the page and the request', () => {
    const doc = defaultDoc()
    const m = aiUserMessage(doc, 'home', 'Make it luxury', store)
    expect(m).toContain('Make it luxury')
    expect(m).toContain(doc.templates.home[0].id)
    expect(m).toContain('raw-hair: Raw hair')
    expect(aiSystemPrompt()).toContain('"ops"')
  })
})
