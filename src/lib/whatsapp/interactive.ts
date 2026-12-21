// ============================================================
// Interactive message payload — shared shape + validation.
//
// The persisted, round-trippable representation of a WhatsApp
// interactive message (reply buttons or a list). This is the single
// source of truth used by:
//   - the inbox composer + automation "send interactive" builders,
//   - the send-message core + automation engine (send + persist),
//   - the message bubble + preview (render),
//   - quick replies (store an interactive snippet).
//
// The field names (`id`/`title`/`description` on buttons/rows) match
// `meta-api.ts`'s `InteractiveButton` / `InteractiveListRow` /
// `InteractiveListSection` on purpose, so a payload maps straight onto
// the Meta send args with no translation.
//
// `validateInteractivePayload` mirrors the throws already inside the
// meta-api senders, but returns a result object so callers (API routes,
// activation checks) can surface a clean error to the user *before* the
// network call rather than turning a bad payload into a 400 from Meta
// mid-conversation.
// ============================================================

import { INTERACTIVE_LIMITS } from './meta-api'

export interface InteractiveButton {
  /** Stable id echoed back in the webhook when tapped. */
  id: string
  /** Visible label (≤ 20 chars per Meta). */
  title: string
}

export interface InteractiveButtonsPayload {
  kind: 'buttons'
  /** Body text shown above the buttons (≤ 1024 chars). */
  body: string
  /** Optional plain-text header (≤ 60 chars). */
  header?: string
  /** Optional grey footer line (≤ 60 chars). */
  footer?: string
  /** 1–3 buttons. */
  buttons: InteractiveButton[]
}

export interface InteractiveListRow {
  /** Stable id echoed back in the webhook when selected. */
  id: string
  /** Row title (≤ 24 chars per Meta). */
  title: string
  /** Optional secondary line (≤ 72 chars). */
  description?: string
}

export interface InteractiveListSection {
  /** Optional section header shown above its rows. */
  title?: string
  rows: InteractiveListRow[]
}

export interface InteractiveListPayload {
  kind: 'list'
  body: string
  header?: string
  footer?: string
  /** Label of the tap-to-expand button on the message bubble (≤ 20 chars). */
  button_label: string
  /** 1–10 rows TOTAL across all sections. */
  sections: InteractiveListSection[]
}

/** One product from the WhatsApp catalog, shown as a card the buyer can add to cart. */
export interface InteractiveProductPayload {
  kind: 'product'
  body: string
  footer?: string
  header?: undefined
  catalog_id: string
  retailer_id: string
  preview?: ShopPreviewItem[]
}

/** Up to 30 catalog products in up to 10 sections; WhatsApp needs a text header. */
export interface InteractiveProductListPayload {
  kind: 'product_list'
  header: string
  body: string
  footer?: string
  catalog_id: string
  sections: { title: string; retailer_ids: string[] }[]
  preview?: ShopPreviewItem[]
}

/** The whole WhatsApp catalog behind a "View catalog" button. */
export interface InteractiveCatalogPayload {
  kind: 'catalog'
  body: string
  footer?: string
  header?: undefined
  /** Product whose photo is the message thumbnail. */
  thumbnail_retailer_id?: string
  preview?: ShopPreviewItem[]
}

/** What the inbox shows for a shop message (never sent to WhatsApp). */
export interface ShopPreviewItem { name: string; image?: string | null; price?: string | null }

/** A WhatsApp Form (Meta Flow) the buyer opens and fills in inside the chat. */
export interface InteractiveFormPayload {
  kind: 'form'
  body: string
  header?: undefined
  footer?: string
  form_id: string
  flow_id: string
  /** Button text, up to 30 characters. */
  cta: string
  /** Form title, for the inbox only. */
  title?: string
}

export const SHOP_LIMITS = { maxProducts: 30, maxSections: 10, sectionTitleMax: 24 } as const

/** Reply buttons or a list: what the flow and automation builders make. */
export type InteractiveMessagePayload =
  | InteractiveButtonsPayload
  | InteractiveListPayload

/** WhatsApp shop messages, sent from the inbox. */
export type ShopMessagePayload = InteractiveProductPayload | InteractiveProductListPayload | InteractiveCatalogPayload

/** Anything that is not reply buttons or a list. */
export type RichMessagePayload = ShopMessagePayload | InteractiveFormPayload

/** Anything the inbox can send as an interactive message. */
export type AnyInteractivePayload = InteractiveMessagePayload | RichMessagePayload

export type InteractiveValidation =
  | { ok: true }
  | { ok: false; error: string }

function ok(): InteractiveValidation {
  return { ok: true }
}
function fail(error: string): InteractiveValidation {
  return { ok: false, error }
}

function validateHeaderFooter(
  header: string | undefined,
  footer: string | undefined,
): InteractiveValidation {
  if (header && header.length > INTERACTIVE_LIMITS.headerTextMaxLength) {
    return fail(
      `Header exceeds the ${INTERACTIVE_LIMITS.headerTextMaxLength}-character limit.`,
    )
  }
  if (footer && footer.length > INTERACTIVE_LIMITS.footerMaxLength) {
    return fail(
      `Footer exceeds the ${INTERACTIVE_LIMITS.footerMaxLength}-character limit.`,
    )
  }
  return ok()
}

/**
 * Validate an interactive payload against Meta's hard limits + our
 * structural rules (non-empty ids/titles, unique ids). Returns a result
 * object rather than throwing so API routes can map it to a 400 with a
 * user-facing message.
 *
 * `unknown` in, narrowed here, so it's safe to call straight on a parsed
 * request body.
 */
export function validateInteractivePayload(
  payload: unknown,
): InteractiveValidation {
  if (!payload || typeof payload !== 'object') {
    return fail('Interactive message payload is required.')
  }
  const p = payload as Partial<AnyInteractivePayload> & { header?: string }

  if (typeof p.body !== 'string' || p.body.trim() === '') {
    return fail('Interactive message body text is required.')
  }
  if (p.body.length > INTERACTIVE_LIMITS.bodyMaxLength) {
    return fail(
      `Body text exceeds the ${INTERACTIVE_LIMITS.bodyMaxLength}-character limit.`,
    )
  }
  const hf = validateHeaderFooter(p.header, p.footer)
  if (!hf.ok) return hf

  if (p.kind === 'buttons') {
    const buttons = (p as InteractiveButtonsPayload).buttons
    if (!Array.isArray(buttons) || buttons.length < 1) {
      return fail('Add at least one reply button.')
    }
    if (buttons.length > INTERACTIVE_LIMITS.maxButtons) {
      return fail(
        `A reply-button message allows at most ${INTERACTIVE_LIMITS.maxButtons} buttons.`,
      )
    }
    const seen = new Set<string>()
    for (const b of buttons) {
      if (!b || typeof b.id !== 'string' || b.id.trim() === '') {
        return fail('Every button needs an id.')
      }
      if (seen.has(b.id)) {
        return fail(`Duplicate button id "${b.id}".`)
      }
      seen.add(b.id)
      if (typeof b.title !== 'string' || b.title.trim() === '') {
        return fail('Every button needs a label.')
      }
      if (b.title.length > INTERACTIVE_LIMITS.buttonTitleMaxLength) {
        return fail(
          `Button label "${b.title}" exceeds the ${INTERACTIVE_LIMITS.buttonTitleMaxLength}-character limit.`,
        )
      }
    }
    return ok()
  }

  if (p.kind === 'list') {
    const list = p as InteractiveListPayload
    if (
      typeof list.button_label !== 'string' ||
      list.button_label.trim() === ''
    ) {
      return fail('The list needs a button label.')
    }
    if (list.button_label.length > INTERACTIVE_LIMITS.buttonTitleMaxLength) {
      return fail(
        `List button label exceeds the ${INTERACTIVE_LIMITS.buttonTitleMaxLength}-character limit.`,
      )
    }
    if (!Array.isArray(list.sections) || list.sections.length < 1) {
      return fail('Add at least one list section.')
    }
    if (list.sections.length > INTERACTIVE_LIMITS.maxListSections) {
      return fail(
        `A list allows at most ${INTERACTIVE_LIMITS.maxListSections} sections.`,
      )
    }
    const seen = new Set<string>()
    let total = 0
    for (const section of list.sections) {
      if (!section || !Array.isArray(section.rows)) {
        return fail('Every list section needs rows.')
      }
      for (const row of section.rows) {
        total++
        if (!row || typeof row.id !== 'string' || row.id.trim() === '') {
          return fail('Every list row needs an id.')
        }
        if (seen.has(row.id)) {
          return fail(`Duplicate list row id "${row.id}".`)
        }
        seen.add(row.id)
        if (typeof row.title !== 'string' || row.title.trim() === '') {
          return fail('Every list row needs a title.')
        }
        if (row.title.length > INTERACTIVE_LIMITS.listRowTitleMaxLength) {
          return fail(
            `List row title "${row.title}" exceeds the ${INTERACTIVE_LIMITS.listRowTitleMaxLength}-character limit.`,
          )
        }
        if (
          row.description &&
          row.description.length >
            INTERACTIVE_LIMITS.listRowDescriptionMaxLength
        ) {
          return fail(
            `List row description exceeds the ${INTERACTIVE_LIMITS.listRowDescriptionMaxLength}-character limit.`,
          )
        }
      }
    }
    if (total < 1) return fail('Add at least one list row.')
    if (total > INTERACTIVE_LIMITS.maxListRowsTotal) {
      return fail(
        `A list allows at most ${INTERACTIVE_LIMITS.maxListRowsTotal} rows in total.`,
      )
    }
    return ok()
  }

  const idOk = (v: unknown) => typeof v === 'string' && v.trim() !== '' && v.length <= 100
  if (p.kind === 'product') {
    const x = p as InteractiveProductPayload
    if (!idOk(x.catalog_id)) return fail('Connect a WhatsApp catalog first.')
    if (!idOk(x.retailer_id)) return fail('Pick a product to send.')
    return ok()
  }
  if (p.kind === 'product_list') {
    const x = p as InteractiveProductListPayload
    if (!idOk(x.catalog_id)) return fail('Connect a WhatsApp catalog first.')
    if (typeof x.header !== 'string' || x.header.trim() === '') return fail('A product list needs a header.')
    if (!Array.isArray(x.sections) || x.sections.length < 1) return fail('Pick at least one product.')
    if (x.sections.length > SHOP_LIMITS.maxSections) return fail(`A product list allows at most ${SHOP_LIMITS.maxSections} sections.`)
    let total = 0
    for (const sec of x.sections) {
      if (!sec || typeof sec.title !== 'string' || sec.title.trim() === '') return fail('Every product section needs a title.')
      if (sec.title.length > SHOP_LIMITS.sectionTitleMax) return fail(`Section title "${sec.title}" is longer than ${SHOP_LIMITS.sectionTitleMax} characters.`)
      if (!Array.isArray(sec.retailer_ids) || sec.retailer_ids.length < 1) return fail('Every product section needs products.')
      for (const r of sec.retailer_ids) if (!idOk(r)) return fail('A product in the list has no id.')
      total += sec.retailer_ids.length
    }
    if (total > SHOP_LIMITS.maxProducts) return fail(`A product list allows at most ${SHOP_LIMITS.maxProducts} products.`)
    return ok()
  }
  if (p.kind === 'catalog') return ok()
  if (p.kind === 'form') {
    const x = p as InteractiveFormPayload
    if (!idOk(x.flow_id) || !idOk(x.form_id)) return fail('Publish the form first.')
    if (typeof x.cta !== 'string' || !x.cta.trim() || x.cta.length > 30) return fail('The form button needs a label of up to 30 characters.')
    return ok()
  }

  return fail('Interactive message must be reply buttons or a list.')
}

/**
 * Short single-line summary used for `conversations.last_message_text`
 * and quick-reply list rows — the body, trimmed, or a sensible fallback.
 */
export function interactivePayloadPreviewText(
  payload: AnyInteractivePayload,
): string {
  const body = payload.body?.trim()
  if (body) return body
  if (payload.kind === 'product') return '[product]'
  if (payload.kind === 'product_list') return '[products]'
  if (payload.kind === 'catalog') return '[catalog]'
  if (payload.kind === 'form') return '[form]'
  return payload.kind === 'buttons' ? '[buttons]' : '[list]'
}
