import { describe, expect, it } from 'vitest'
import { defaultDoc } from './doc'
import * as E from './edit'

const home = (d: ReturnType<typeof defaultDoc>) => d.templates.home.map((s) => s.type)

describe('site edits', () => {
  it('adds after a section and leaves the original untouched', () => {
    const d = defaultDoc()
    const before = JSON.stringify(d)
    const r = E.addSection(d, 'template', 'home', 'rich_text', d.templates.home[0].id)
    expect(JSON.stringify(d)).toBe(before)
    expect(home(r.doc)[1]).toBe('rich_text')
    expect(r.id).toBeTruthy()
  })
  it('refuses a second single section and sections from other templates', () => {
    const d = defaultDoc()
    expect(E.addSection(d, 'template', 'home', 'price_list').id).toBeNull()
    expect(E.addSection(d, 'template', 'home', 'main_product').id).toBeNull()
    expect(E.addSection(d, 'header', 'home', 'header').id).toBeNull()
  })
  it('moves, duplicates, hides and removes', () => {
    const d = defaultDoc()
    const id = d.templates.home[0].id
    const moved = E.moveSection(d, 'home', id, 3)
    expect(moved.templates.home[3].id).toBe(id)
    const dup = E.duplicateSection(d, 'home', id)
    expect(dup.doc.templates.home[1].type).toBe('image_banner')
    expect(dup.doc.templates.home[1].blocks[0].id).not.toBe(d.templates.home[0].blocks[0].id)
    expect(E.setSectionOn(d, 'home', id, false).templates.home[0].on).toBe(false)
    expect(E.removeSection(d, 'home', id).templates.home.some((s) => s.id === id)).toBe(false)
  })
  it('never removes or hides required sections', () => {
    const d = defaultDoc()
    const header = d.header.find((s) => s.type === 'header')!.id
    expect(E.removeSection(d, 'home', header)).toBe(d)
    expect(E.setSectionOn(d, 'home', header, false).header.find((s) => s.id === header)!.on).toBe(true)
  })
  it('edits blocks within limits', () => {
    const d = defaultDoc()
    const banner = d.templates.home[0]
    expect(E.addBlock(d, 'home', banner.id, 'heading').id).toBeTruthy()
    const two = E.addBlock(d, 'home', banner.id, 'heading').doc
    expect(E.addBlock(two, 'home', banner.id, 'heading').id).toBeNull()
    const b0 = banner.blocks[0].id
    expect(E.moveBlock(d, 'home', banner.id, b0, 2).templates.home[0].blocks[2].id).toBe(b0)
    expect(E.removeBlock(d, 'home', banner.id, b0).templates.home[0].blocks.length).toBe(banner.blocks.length - 1)
    expect(E.setBlockSetting(d, 'home', banner.id, b0, 'text', 'Hi').templates.home[0].blocks[0].settings.text).toBe('Hi')
  })
  it('labels blocks with their words', () => {
    const d = defaultDoc()
    expect(E.blockLabel(d.templates.home[0], d.templates.home[0].blocks[0])).toMatch(/^Heading – Made for you/)
  })
})
