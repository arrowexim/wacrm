// Editing operations on a website document. Each returns a new document
// (the input is never changed), so the editor can keep an undo history
// by holding on to old documents.

import { makeBlock, makeSection, MAX_BLOCKS, MAX_SECTIONS, newId, type Block, type Section, type SiteDoc } from './doc'
import { SECTIONS, type GroupId, type TemplateId } from './schema'

const clone = <T,>(x: T): T => JSON.parse(JSON.stringify(x)) as T

export function listOf(doc: SiteDoc, group: GroupId, template: TemplateId): Section[] {
  return group === 'header' ? doc.header : group === 'footer' ? doc.footer : doc.templates[template]
}
function setList(doc: SiteDoc, group: GroupId, template: TemplateId, list: Section[]): void {
  if (group === 'header') doc.header = list
  else if (group === 'footer') doc.footer = list
  else doc.templates[template] = list
}

export interface Found {
  group: GroupId
  index: number
  section: Section
}
export function findSection(doc: SiteDoc, template: TemplateId, id: string): Found | null {
  for (const group of ['header', 'template', 'footer'] as GroupId[]) {
    const list = listOf(doc, group, template)
    const index = list.findIndex((s) => s.id === id)
    if (index >= 0) return { group, index, section: list[index] }
  }
  return null
}

/** Change one section (or one of its blocks) in place on a copy. */
function edit(doc: SiteDoc, template: TemplateId, id: string, fn: (s: Section, list: Section[], f: Found) => void): SiteDoc {
  const next = clone(doc)
  const f = findSection(next, template, id)
  if (f) fn(f.section, listOf(next, f.group, template), f)
  return next
}

export function canAddSection(doc: SiteDoc, group: GroupId, template: TemplateId, type: string): boolean {
  const def = SECTIONS[type]
  if (!def || def.group !== group) return false
  if (def.templates && !def.templates.includes(template)) return false
  const list = listOf(doc, group, template)
  if (list.length >= MAX_SECTIONS) return false
  return !(def.single && list.some((s) => s.type === type))
}

export function addSection(doc: SiteDoc, group: GroupId, template: TemplateId, type: string, afterId?: string | null): { doc: SiteDoc; id: string | null } {
  if (!canAddSection(doc, group, template, type)) return { doc, id: null }
  const next = clone(doc)
  const list = listOf(next, group, template)
  const s = makeSection(type)
  const at = afterId ? list.findIndex((x) => x.id === afterId) : -1
  list.splice(at < 0 ? list.length : at + 1, 0, s)
  return { doc: next, id: s.id }
}

export function moveSection(doc: SiteDoc, template: TemplateId, id: string, to: number): SiteDoc {
  return edit(doc, template, id, (_s, list, f) => {
    const [x] = list.splice(f.index, 1)
    list.splice(Math.max(0, Math.min(list.length, to)), 0, x)
  })
}

export function removeSection(doc: SiteDoc, template: TemplateId, id: string): SiteDoc {
  const f = findSection(doc, template, id)
  if (!f || SECTIONS[f.section.type]?.required) return doc
  const next = clone(doc)
  setList(next, f.group, template, listOf(next, f.group, template).filter((s) => s.id !== id))
  return next
}

export function duplicateSection(doc: SiteDoc, template: TemplateId, id: string): { doc: SiteDoc; id: string | null } {
  const f = findSection(doc, template, id)
  if (!f || SECTIONS[f.section.type]?.single || listOf(doc, f.group, template).length >= MAX_SECTIONS) return { doc, id: null }
  const next = clone(doc)
  const copy: Section = { ...clone(f.section), id: newId('s'), blocks: f.section.blocks.map((b) => ({ ...clone(b), id: newId('b') })) }
  listOf(next, f.group, template).splice(f.index + 1, 0, copy)
  return { doc: next, id: copy.id }
}

export function setSectionOn(doc: SiteDoc, template: TemplateId, id: string, on: boolean): SiteDoc {
  return edit(doc, template, id, (s) => {
    s.on = on || !!SECTIONS[s.type]?.required
  })
}

export function setSectionSetting(doc: SiteDoc, template: TemplateId, id: string, key: string, value: unknown): SiteDoc {
  return edit(doc, template, id, (s) => {
    s.settings[key] = value
  })
}

// ---------- blocks ----------
export function blockTypesFor(section: Section): { type: string; name: string; full: boolean }[] {
  const defs = SECTIONS[section.type]?.blocks ?? {}
  return Object.entries(defs).map(([type, d]) => ({
    type,
    name: d.name,
    full: section.blocks.length >= MAX_BLOCKS || (!!d.limit && section.blocks.filter((b) => b.type === type).length >= d.limit),
  }))
}

export function addBlock(doc: SiteDoc, template: TemplateId, sectionId: string, type: string): { doc: SiteDoc; id: string | null } {
  const f = findSection(doc, template, sectionId)
  if (!f) return { doc, id: null }
  const opt = blockTypesFor(f.section).find((b) => b.type === type)
  if (!opt || opt.full) return { doc, id: null }
  const b = makeBlock(f.section.type, type)
  return { doc: edit(doc, template, sectionId, (s) => void s.blocks.push(b)), id: b.id }
}

function editBlock(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string, fn: (b: Block, s: Section, i: number) => void): SiteDoc {
  return edit(doc, template, sectionId, (s) => {
    const i = s.blocks.findIndex((b) => b.id === blockId)
    if (i >= 0) fn(s.blocks[i], s, i)
  })
}

export function moveBlock(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string, to: number): SiteDoc {
  return editBlock(doc, template, sectionId, blockId, (_b, s, i) => {
    const [x] = s.blocks.splice(i, 1)
    s.blocks.splice(Math.max(0, Math.min(s.blocks.length, to)), 0, x)
  })
}
export function removeBlock(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string): SiteDoc {
  return editBlock(doc, template, sectionId, blockId, (_b, s, i) => void s.blocks.splice(i, 1))
}
export function duplicateBlock(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string): { doc: SiteDoc; id: string | null } {
  const f = findSection(doc, template, sectionId)
  const b = f?.section.blocks.find((x) => x.id === blockId)
  if (!f || !b || blockTypesFor(f.section).find((t) => t.type === b.type)?.full) return { doc, id: null }
  const copy = { ...clone(b), id: newId('b') }
  return { doc: editBlock(doc, template, sectionId, blockId, (_x, s, i) => void s.blocks.splice(i + 1, 0, copy)), id: copy.id }
}
export function setBlockOn(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string, on: boolean): SiteDoc {
  return editBlock(doc, template, sectionId, blockId, (b) => {
    b.on = on
  })
}
export function setBlockSetting(doc: SiteDoc, template: TemplateId, sectionId: string, blockId: string, key: string, value: unknown): SiteDoc {
  return editBlock(doc, template, sectionId, blockId, (b) => {
    b.settings[key] = value
  })
}

/** A short label for a block in the tree, from its own words. */
export function blockLabel(section: Section, b: Block): string {
  const name = SECTIONS[section.type]?.blocks?.[b.type]?.name ?? b.type
  const words = [b.settings.text, b.settings.label, b.settings.q, b.settings.heading, b.settings.author, b.settings.value].find((v) => typeof v === 'string' && v.trim())
  const plain = typeof words === 'string' ? words.replace(/\*\*|\*|\[|\]\([^)]*\)/g, '').trim() : ''
  return plain ? `${name} – ${plain.length > 28 ? `${plain.slice(0, 28)}…` : plain}` : name
}
