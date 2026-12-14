// AI edits for the theme editor. The model never writes the site
// document itself: it answers with a short list of operations, and every
// one is checked against the section schema before it is applied. The
// result goes back to the editor as an unsaved change the owner can
// look at, undo or save.

import {
  BODY_FONTS,
  BUTTON_SHAPES,
  CARD_RATIOS,
  CARD_STYLES,
  cleanDoc,
  cleanField,
  HEADING_FONTS,
  makeBlock,
  makeSection,
  MAX_BLOCKS,
  MAX_SECTIONS,
  PAGE_WIDTHS,
  SCALES,
  SPACINGS,
  type Scheme,
  type Section,
  type SiteDoc,
} from './doc'
import { findSection, listOf } from './edit'
import { SECTIONS, TEMPLATE_LABELS, type Field, type GroupId, type TemplateId } from './schema'

export const MAX_AI_OPS = 40
export const MAX_REQUEST = 600

export interface AiStoreContext {
  title: string
  collections: { handle: string; name: string }[]
  products: { id: string; name: string }[]
}

// ---------- the prompt ----------

const THEME_FIELDS: Record<string, readonly string[] | 'bool' | 'size'> = {
  heading_font: HEADING_FONTS,
  body_font: BODY_FONTS,
  heading_scale: SCALES,
  body_size: 'size',
  buttons: BUTTON_SHAPES,
  width: PAGE_WIDTHS,
  spacing: SPACINGS,
  card_ratio: CARD_RATIOS,
  card_style: CARD_STYLES,
  animations: 'bool',
}

function fieldSpec(f: Field): string {
  switch (f.type) {
    case 'select':
      return `${f.id}: one of ${f.options.map((o) => JSON.stringify(o)).join('|')}`
    case 'range':
      return `${f.id}: number ${f.min}-${f.max}${f.unit ? ' ' + f.unit : ''}`
    case 'toggle':
      return `${f.id}: true|false`
    case 'scheme':
      return `${f.id}: colour scheme 0-4`
    case 'text':
      return `${f.id}: text (max ${f.max ?? 200})`
    case 'textarea':
      return `${f.id}: text`
    case 'richtext':
      return `${f.id}: rich text (**bold**, *italic*, [label](/link), "- " bullets)`
    case 'link':
      return `${f.id}: link (/collections/all, /pages/about, /pages/contact, /blogs/news, #anchor, https://…)`
    case 'collection':
      return `${f.id}: collection handle or "all"`
    case 'product':
      return `${f.id}: product id`
    case 'image':
    case 'video':
      return `${f.id}: (${f.type}; you cannot set this)`
    case 'css':
      return `${f.id}: CSS for this section only (plain declarations or rules)`
    case 'heading':
      return ''
  }
}

function short(v: unknown): unknown {
  if (typeof v === 'string') return v.length > 160 ? v.slice(0, 157) + '…' : v
  return v
}

function sectionView(s: Section): Record<string, unknown> {
  return {
    id: s.id,
    type: s.type,
    ...(s.on ? {} : { hidden: true }),
    settings: Object.fromEntries(Object.entries(s.settings).filter(([, v]) => v !== '').map(([k, v]) => [k, short(v)])),
    ...(s.blocks.length
      ? {
          blocks: s.blocks.map((b) => ({
            id: b.id,
            type: b.type,
            ...(b.on ? {} : { hidden: true }),
            settings: Object.fromEntries(Object.entries(b.settings).filter(([, v]) => v !== '').map(([k, v]) => [k, short(v)])),
          })),
        }
      : {}),
  }
}

/** Every section type that could appear on this template, with its fields. */
function catalog(template: TemplateId): string {
  const lines: string[] = []
  for (const [type, d] of Object.entries(SECTIONS)) {
    if (d.templates && !d.templates.includes(template)) continue
    const flags = [d.group !== 'template' ? `${d.group} only` : '', d.single ? 'one only' : '', d.required ? 'cannot remove' : ''].filter(Boolean)
    lines.push(`- ${type} — ${d.name}${flags.length ? ` (${flags.join(', ')})` : ''}: ${d.description}`)
    if (d.fields.length) lines.push(`    fields: ${d.fields.map(fieldSpec).filter(Boolean).join('; ')}`)
    for (const [bt, bd] of Object.entries(d.blocks ?? {})) {
      lines.push(`    block ${bt}${bd.limit ? ` (max ${bd.limit})` : ''}: ${bd.fields.map(fieldSpec).filter(Boolean).join('; ') || 'no fields'}`)
    }
  }
  return lines.join('\n')
}

export function aiSystemPrompt(): string {
  return `You edit an online store's website theme for its owner. You get the page's current sections as JSON, the section types you may use, and the owner's request.
Answer with JSON only, no other text:
{"summary": "<one or two short sentences saying what you changed, in the owner's language>", "ops": [ ... ]}

Operations (use ids exactly as given; a section you add gets the "ref" you choose, which later operations can use as its id):
{"op":"set","section":"<id>","field":"<field>","value":<value>}
{"op":"set","section":"<id>","block":"<block id>","field":"<field>","value":<value>}
{"op":"add_section","type":"<type>","after":"<section id or null for the end>","ref":"new1","settings":{...},"blocks":[{"type":"<block type>","settings":{...}}]}
{"op":"remove_section","section":"<id>"}
{"op":"move_section","section":"<id>","to":<0-based position in its group>}
{"op":"show","section":"<id>","block":"<optional block id>","on":true|false}
{"op":"add_block","section":"<id>","type":"<block type>","settings":{...}}
{"op":"remove_block","section":"<id>","block":"<block id>"}
{"op":"theme","field":"<theme field>","value":<value>}
{"op":"scheme","index":<0-4>,"colors":["<background>","<text>","<button>","<button text>","<card>"]}

Rules:
- Do only what was asked. Keep everything else as it is. Prefer changing existing sections over adding new ones.
- Write real, specific copy for this store; never placeholder text like "Lorem ipsum" or "Your heading". Do not invent prices, discounts, phone numbers or claims the owner did not give.
- "blocks" in add_section replaces the section's default blocks; leave it out to keep the defaults.
- You cannot add or change photos or videos. If the request needs one, change what you can and say in the summary that the owner should add the photo.
- Colours are 6-digit hex like #1b1722. Keep text readable against its background.
- Theme fields: ${Object.entries(THEME_FIELDS)
    .map(([k, v]) => `${k}: ${v === 'bool' ? 'true|false' : v === 'size' ? 'number 13-20' : v.map((o) => JSON.stringify(o)).join('|')}`)
    .join('; ')}.
- If the request cannot be done with these operations, return "ops": [] and say why in the summary.
- At most ${MAX_AI_OPS} operations.`
}

export function aiUserMessage(doc: SiteDoc, template: TemplateId, request: string, store: AiStoreContext): string {
  const page = {
    header: doc.header.map(sectionView),
    [template]: doc.templates[template].map(sectionView),
    footer: doc.footer.map(sectionView),
  }
  const schemes = doc.theme.schemes.map((s, i) => `${i}: ${s.join(' ')}`).join('\n')
  const theme = Object.fromEntries(Object.keys(THEME_FIELDS).map((k) => [k, (doc.theme as unknown as Record<string, unknown>)[k]]))
  return [
    `Store: ${store.title || 'Online store'}`,
    `Page being edited: ${TEMPLATE_LABELS[template]}`,
    store.collections.length ? `Collections (handle: name): ${store.collections.slice(0, 40).map((c) => `${c.handle}: ${c.name}`).join('; ')}` : '',
    store.products.length ? `Products (id: name): ${store.products.slice(0, 60).map((p) => `${p.id}: ${p.name}`).join('; ')}` : '',
    `Theme: ${JSON.stringify(theme)}`,
    `Colour schemes [background, text, button, button text, card]:\n${schemes}`,
    `Section types:\n${catalog(template)}`,
    `Current page:\n${JSON.stringify(page)}`,
    `Owner's request: ${request.slice(0, MAX_REQUEST)}`,
  ]
    .filter(Boolean)
    .join('\n\n')
}

// ---------- reading the answer ----------

export interface AiPlan {
  summary: string
  ops: Record<string, unknown>[]
}

export function parsePlan(raw: string): AiPlan | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const j = JSON.parse(m[0]) as { summary?: unknown; ops?: unknown }
    const ops = Array.isArray(j.ops) ? j.ops.filter((o): o is Record<string, unknown> => !!o && typeof o === 'object' && !Array.isArray(o)) : []
    const summary = typeof j.summary === 'string' ? j.summary.trim().slice(0, 600) : ''
    if (!summary && !ops.length) return null
    return { summary, ops: ops.slice(0, MAX_AI_OPS) }
  } catch {
    return null
  }
}

// ---------- applying ----------

export interface ApplyResult {
  doc: SiteDoc
  applied: number
  skipped: string[]
  /** Sections that changed or were added, for the editor to select. */
  touched: string[]
}

const str = (v: unknown) => (typeof v === 'string' ? v : '')
const HEX = /^#[0-9a-f]{6}$/i

function settable(f: Field | undefined): f is Field {
  return !!f && f.type !== 'image' && f.type !== 'video'
}

function cleanValue(f: Field, v: unknown, store: AiStoreContext): unknown | undefined {
  if (f.type === 'product') {
    const id = str(v)
    return store.products.some((p) => p.id === id) ? id : undefined
  }
  if (f.type === 'collection') {
    const h = str(v)
    return h === 'all' || store.collections.some((c) => c.handle === h) ? h : undefined
  }
  if (f.type === 'select' && !(typeof v === 'string' && f.options.includes(v))) return undefined
  if (f.type === 'link' && v !== '' && cleanField(f, v) === '') return undefined
  if ((f.type === 'range' || f.type === 'scheme') && !(typeof v === 'number' || (typeof v === 'string' && v.trim() !== ''))) return undefined
  if (f.type === 'toggle' && typeof v !== 'boolean') return undefined
  if ((f.type === 'text' || f.type === 'textarea' || f.type === 'richtext') && typeof v !== 'string') return undefined
  return cleanField(f, v)
}

function cleanSettings(fields: Field[], raw: unknown, store: AiStoreContext): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const f = fields.find((x) => x.id === k)
    if (!settable(f)) continue
    const c = cleanValue(f, v, store)
    if (c !== undefined) out[k] = c
  }
  return out
}

/** Apply the model's operations to a copy of the document, skipping anything invalid. */
export function applyPlan(input: SiteDoc, template: TemplateId, ops: Record<string, unknown>[], store: AiStoreContext): ApplyResult {
  const doc = JSON.parse(JSON.stringify(input)) as SiteDoc
  const refs = new Map<string, string>()
  const skipped: string[] = []
  const touched = new Set<string>()
  let applied = 0
  const sid = (v: unknown) => {
    const s = str(v)
    return refs.get(s) ?? s
  }
  const find = (v: unknown) => findSection(doc, template, sid(v))

  for (const op of ops.slice(0, MAX_AI_OPS)) {
    const kind = str(op.op)
    const fail = (why: string) => void skipped.push(`${kind || 'unknown'}: ${why}`)
    switch (kind) {
      case 'set': {
        const f = find(op.section)
        if (!f) {
          fail('section not found')
          break
        }
        const def = SECTIONS[f.section.type]
        if (op.block !== undefined && op.block !== null && op.block !== '') {
          const b = f.section.blocks.find((x) => x.id === str(op.block))
          const field = b && def.blocks?.[b.type]?.fields.find((x) => x.id === str(op.field))
          if (!b || !settable(field)) {
            fail(`cannot set ${str(op.field)}`)
            break
          }
          const v = cleanValue(field, op.value, store)
          if (v === undefined) {
            fail(`bad value for ${field.id}`)
            break
          }
          b.settings[field.id] = v
        } else {
          const field = def.fields.find((x) => x.id === str(op.field))
          if (!settable(field)) {
            fail(`cannot set ${str(op.field)}`)
            break
          }
          const v = cleanValue(field, op.value, store)
          if (v === undefined) {
            fail(`bad value for ${field.id}`)
            break
          }
          f.section.settings[field.id] = v
        }
        touched.add(f.section.id)
        applied++
        break
      }
      case 'add_section': {
        const type = str(op.type)
        const def = SECTIONS[type]
        if (!def || def.required || (def.templates && !def.templates.includes(template))) {
          fail(`cannot add ${type}`)
          break
        }
        const group: GroupId = def.group
        const list = listOf(doc, group, template)
        if (list.length >= MAX_SECTIONS || (def.single && list.some((s) => s.type === type))) {
          fail(`no room for ${type}`)
          break
        }
        let blocks: { type: string; settings?: Record<string, unknown> }[] | undefined
        if (Array.isArray(op.blocks)) {
          blocks = []
          const counts: Record<string, number> = {}
          for (const raw of op.blocks.slice(0, MAX_BLOCKS)) {
            const bt = str((raw as Record<string, unknown>)?.type)
            const bd = def.blocks?.[bt]
            if (!bd) continue
            counts[bt] = (counts[bt] ?? 0) + 1
            if (bd.limit && counts[bt] > bd.limit) continue
            blocks.push({ type: bt, settings: cleanSettings(bd.fields, (raw as Record<string, unknown>).settings, store) })
          }
        }
        const s = makeSection(type, cleanSettings(def.fields, op.settings, store), blocks)
        const afterId = op.after ? sid(op.after) : null
        const at = afterId ? list.findIndex((x) => x.id === afterId) : -1
        list.splice(at < 0 ? list.length : at + 1, 0, s)
        if (str(op.ref)) refs.set(str(op.ref), s.id)
        touched.add(s.id)
        applied++
        break
      }
      case 'remove_section': {
        const f = find(op.section)
        if (!f || SECTIONS[f.section.type]?.required) {
          fail('cannot remove that section')
          break
        }
        listOf(doc, f.group, template).splice(f.index, 1)
        touched.delete(f.section.id)
        applied++
        break
      }
      case 'move_section': {
        const f = find(op.section)
        const to = typeof op.to === 'number' ? Math.round(op.to) : NaN
        if (!f || !Number.isFinite(to)) {
          fail('cannot move that section')
          break
        }
        const list = listOf(doc, f.group, template)
        const [x] = list.splice(f.index, 1)
        list.splice(Math.max(0, Math.min(list.length, to)), 0, x)
        touched.add(x.id)
        applied++
        break
      }
      case 'show': {
        const f = find(op.section)
        if (!f || typeof op.on !== 'boolean') {
          fail('cannot show or hide that')
          break
        }
        if (op.block) {
          const b = f.section.blocks.find((x) => x.id === str(op.block))
          if (!b) {
            fail('block not found')
            break
          }
          b.on = op.on
        } else {
          if (!op.on && SECTIONS[f.section.type]?.required) {
            fail('cannot hide that section')
            break
          }
          f.section.on = op.on
        }
        touched.add(f.section.id)
        applied++
        break
      }
      case 'add_block': {
        const f = find(op.section)
        const bt = str(op.type)
        const bd = f && SECTIONS[f.section.type].blocks?.[bt]
        if (!f || !bd || f.section.blocks.length >= MAX_BLOCKS || (bd.limit && f.section.blocks.filter((b) => b.type === bt).length >= bd.limit)) {
          fail(`cannot add a ${bt} block`)
          break
        }
        f.section.blocks.push(makeBlock(f.section.type, bt, cleanSettings(bd.fields, op.settings, store)))
        touched.add(f.section.id)
        applied++
        break
      }
      case 'remove_block': {
        const f = find(op.section)
        const i = f ? f.section.blocks.findIndex((b) => b.id === str(op.block)) : -1
        if (!f || i < 0) {
          fail('block not found')
          break
        }
        f.section.blocks.splice(i, 1)
        touched.add(f.section.id)
        applied++
        break
      }
      case 'theme': {
        const key = str(op.field)
        const spec = THEME_FIELDS[key]
        const v = op.value
        const t = doc.theme as unknown as Record<string, unknown>
        if (spec === 'bool' && typeof v === 'boolean') t[key] = v
        else if (spec === 'size' && typeof v === 'number') t[key] = Math.min(20, Math.max(13, Math.round(v)))
        else if (Array.isArray(spec) && typeof v === 'string' && spec.includes(v)) t[key] = v
        else {
          fail(`bad theme value for ${key}`)
          break
        }
        applied++
        break
      }
      case 'scheme': {
        const i = typeof op.index === 'number' ? op.index : -1
        const colors = Array.isArray(op.colors) ? op.colors : []
        if (!Number.isInteger(i) || i < 0 || i > 4 || colors.length !== 5 || !colors.every((c) => typeof c === 'string' && HEX.test(c))) {
          fail('bad colour scheme')
          break
        }
        doc.theme.schemes[i] = colors.map((c) => (c as string).toLowerCase()) as Scheme
        applied++
        break
      }
      default:
        fail('unknown operation')
    }
  }
  const clean = cleanDoc(doc)
  return { doc: clean, applied, skipped, touched: [...touched].filter((id) => !!findSection(clean, template, id)) }
}
