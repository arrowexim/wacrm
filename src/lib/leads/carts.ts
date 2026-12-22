// ============================================================
// Abandoned-cart recovery.
//
// Carts come from two places: checkouts left on a connected store (Wix)
// and OrchidBird website checkouts that went to PayPal but weren't paid.
// Each cart becomes a hot lead and a row in cart_recoveries, then a
// recovery flow of up to 4 timed steps runs: a WhatsApp template or an
// email from the business's own mailbox, each with an optional discount
// code. Paying (the same checkout, or a new website order by the same
// buyer) marks the cart recovered, stops the flow and wins the lead.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import type { AbandonedCart } from '@/lib/channels/types'
import { cleanPhone, cleanEmail } from './capture'
import { logActivity } from './workflow'
import { isAbandoned } from '@/lib/store/order-status'
import { alertOwner } from '@/lib/sales/owner-alert'

type Db = SupabaseClient

/* ------------------------------------------------------------ helpers */

/** Store phones often lack the country code: "832-820-2950" → "+18328202950" with dial "1". */
export function cartPhone(raw: string | null, dial: string): string | null {
  if (!raw) return null
  const t = raw.trim()
  if (t.startsWith('+') || t.startsWith('00')) return cleanPhone(t)
  const digits = t.replace(/\D/g, '').replace(/^0+/, '')
  if (!digits) return null
  if (digits.length === 10 && dial) return cleanPhone(`+${dial}${digits}`)
  return digits.length > 10 ? cleanPhone(`+${digits}`) : null
}

export function cartSummary(c: Pick<AbandonedCart, 'lines'>): string {
  return c.lines
    .map((l) => `${l.qty} × ${l.name}${l.option ? ` (${l.option})` : ''}`)
    .join(', ')
    .slice(0, 480)
}

/** Template params for a WhatsApp reminder: {{1}} name, {{2}} link, {{3}} total, {{4}} code — only as many as the template has. */
export function cartTemplateParams(body: string, c: Pick<AbandonedCart, 'firstName' | 'checkoutUrl' | 'currency' | 'total'>, code = ''): string[] {
  const n = Math.max(0, ...[...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))
  const values = [c.firstName || 'there', c.checkoutUrl || '', `${c.currency} ${Number(c.total).toFixed(2)}`, code]
  return values.slice(0, Math.min(n, 4))
}

/* ------------------------------------------------------------ the flow */

export type CartChannel = 'whatsapp' | 'email'
export interface CartStep {
  delay_hours: number
  channel: CartChannel
  template: string | null
  language: string | null
  subject: string
  body: string
  code: string
}
export const MAX_STEPS = 4
export const STEP_DELAYS = [1, 2, 4, 8, 12, 24, 48, 72, 120, 168] as const
/** Carts older than this stop getting messages and count as lost. */
export const LOST_AFTER_DAYS = 14

export const DEFAULT_EMAIL = {
  subject: 'You left something in your cart',
  body: 'Hi {name},\n\nYou left {items} in your cart at {store}. Your total is {total}.\n\nFinish your order here: {link}\n{code_line}\nAny questions? Just reply to this email and we will help.',
}

export function cleanSteps(raw: unknown): CartStep[] {
  if (!Array.isArray(raw)) return []
  const out: CartStep[] = []
  for (const s of raw.slice(0, MAX_STEPS)) {
    if (!s || typeof s !== 'object') continue
    const o = s as Record<string, unknown>
    const channel: CartChannel = o.channel === 'email' ? 'email' : 'whatsapp'
    const delay = Number(o.delay_hours)
    const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')
    out.push({
      delay_hours: Number.isFinite(delay) ? Math.min(336, Math.max(0, Math.round(delay))) : 1,
      channel,
      template: channel === 'whatsapp' ? str(o.template, 120) || null : null,
      language: channel === 'whatsapp' ? str(o.language, 20) || null : null,
      subject: channel === 'email' ? str(o.subject, 150) : '',
      body: channel === 'email' ? str(o.body, 3000) : '',
      code: str(o.code, 40).replace(/[^\w-]/g, '').toUpperCase(),
    })
  }
  return out.sort((a, b) => a.delay_hours - b.delay_hours)
}

interface CartSettings {
  account_id: string
  cart_template: string | null
  cart_language: string | null
  cart_delay_hours: number
  cart_default_dial: string
  cart_steps?: unknown
  cart_min_total?: number | string | null
  cart_website?: boolean | null
}

/** The flow to run: the saved steps, or the older single WhatsApp reminder. */
export function effectiveSteps(cs: Pick<CartSettings, 'cart_steps' | 'cart_template' | 'cart_language' | 'cart_delay_hours'>): CartStep[] {
  const steps = cleanSteps(cs.cart_steps)
  if (steps.length) return steps
  if (!cs.cart_template) return []
  return [{ delay_hours: cs.cart_delay_hours ?? 1, channel: 'whatsapp', template: cs.cart_template, language: cs.cart_language, subject: '', body: '', code: '' }]
}

export interface FillVars { name: string; items: string; total: string; link: string; code: string; store: string }
export function fillText(t: string, v: FillVars): string {
  const codeLine = v.code ? `Use code ${v.code} at checkout for a little extra off.\n` : ''
  return t
    .replace(/\{name\}/g, v.name)
    .replace(/\{items\}/g, v.items)
    .replace(/\{total\}/g, v.total)
    .replace(/\{link\}/g, v.link)
    .replace(/\{code_line\}\n?/g, codeLine)
    .replace(/\{code\}/g, v.code)
    .replace(/\{store\}/g, v.store)
}

export const dueAt = (cartAt: string, step: CartStep | undefined): string | null =>
  step ? new Date(new Date(cartAt).getTime() + step.delay_hours * 3600_000).toISOString() : null

/**
 * The first step still worth sending for a cart first seen now: steps more
 * than a day overdue are skipped, so turning recovery on doesn't message
 * week-old carts in a burst.
 */
export function firstStep(cartAt: string, steps: CartStep[], now = Date.now()): number {
  for (let i = 0; i < steps.length; i++) {
    const at = new Date(dueAt(cartAt, steps[i])!).getTime()
    if (at >= now - 24 * 3600_000) return i
  }
  return steps.length
}

/** A website checkout as a cart. */
export function storeOrderCart(o: {
  id: string; status: string; created_at: string; buyer_name: string | null; buyer_email: string | null; buyer_phone: string | null
  currency: string | null; total: number | string; lines: unknown
}, link: string | null): AbandonedCart {
  const [first, ...rest] = (o.buyer_name ?? '').trim().split(/\s+/)
  const lines = Array.isArray(o.lines) ? (o.lines as { description?: string; name?: string; qty?: number; unitPrice?: number }[]) : []
  return {
    id: o.id,
    createdAt: o.created_at,
    recovered: o.status === 'paid',
    firstName: first || null,
    lastName: rest.join(' ') || null,
    email: cleanEmail(o.buyer_email),
    phone: o.buyer_phone,
    currency: o.currency || 'USD',
    total: Number(o.total) || 0,
    lines: lines.map((l) => ({ name: String(l.description ?? l.name ?? 'Item').slice(0, 200), option: null, qty: Number(l.qty) || 1, price: Number(l.unitPrice) || 0 })),
    checkoutUrl: link,
  }
}

export interface CartEvent { at: string; kind: 'abandoned' | 'sent' | 'skipped' | 'failed' | 'recovered' | 'stopped' | 'resumed' | 'lost' | 'note'; channel?: CartChannel; step?: number; text?: string }

/* ------------------------------------------------------------ rows */

export interface CartRow {
  id: string
  account_id: string
  channel_id: string | null
  source: string
  external_id: string
  lead_id: string | null
  status: string
  buyer_name: string | null
  email: string | null
  phone: string | null
  lines: { name: string; option: string | null; qty: number; price: number }[]
  checkout_url: string | null
  total: number | string | null
  currency: string | null
  cart_at: string | null
  step: number
  next_at: string | null
  last_sent_at: string | null
  recovered_at: string | null
  recovered_total: number | string | null
  events: CartEvent[]
  created_at: string
}
export const CART_COLS =
  'id, account_id, channel_id, source, external_id, lead_id, status, buyer_name, email, phone, lines, checkout_url, total, currency, cart_at, step, next_at, last_sent_at, recovered_at, recovered_total, events, created_at'

const ev = (e: Omit<CartEvent, 'at'>): CartEvent => ({ at: new Date().toISOString(), ...e })
const withEvent = (row: Pick<CartRow, 'events'>, e: Omit<CartEvent, 'at'>) => [...(Array.isArray(row.events) ? row.events : []), ev(e)].slice(-40)

/* ------------------------------------------------------------ run */

const SETTINGS_COLS = 'account_id, cart_template, cart_language, cart_delay_hours, cart_default_dial, cart_steps, cart_min_total, cart_website'
const OLD_SETTINGS_COLS = 'account_id, cart_template, cart_language, cart_delay_hours, cart_default_dial'

interface Source { channelId: string | null; source: string; store: string; cart: AbandonedCart }

/** Every 30 minutes, for businesses with cart recovery on (or one business, for "Check now"). */
export async function runCartRecovery(db: Db, onlyAccount?: string): Promise<{ carts: number; reminded: number; recovered: number }> {
  const totals = { carts: 0, reminded: 0, recovered: 0 }
  const q = (cols: string) => {
    let s = db.from('lead_capture').select(cols).eq('cart_enabled', true).limit(500)
    if (onlyAccount) s = s.eq('account_id', onlyAccount)
    return s
  }
  const first = await q(SETTINGS_COLS)
  let settings = first.data
  let advanced = true
  if (first.error) {
    // Migration 113 not run yet: the old single-reminder flow, Wix only.
    ;({ data: settings } = await q(OLD_SETTINGS_COLS))
    advanced = false
  }
  for (const cs of (settings ?? []) as unknown as CartSettings[]) {
    const steps = effectiveSteps(cs)
    const sources = await collectCarts(db, cs, advanced)
    const minTotal = Number(cs.cart_min_total) || 0
    for (const src of sources) {
      totals.carts++
      const r = await ingest(db, cs, steps, src, minTotal, advanced)
      if (r === 'recovered') totals.recovered++
      if (r === 'reminded') totals.reminded++
    }
    if (!advanced) continue
    totals.reminded += await runDue(db, cs, steps)
    // Old carts nobody paid for.
    await db
      .from('cart_recoveries')
      .update({ status: 'lost', next_at: null, updated_at: new Date().toISOString() })
      .eq('account_id', cs.account_id)
      .in('status', ['open', 'reminded', 'no_contact', 'new'])
      .lt('cart_at', new Date(Date.now() - LOST_AFTER_DAYS * 86400_000).toISOString())
  }
  return totals
}

async function collectCarts(db: Db, cs: CartSettings, advanced: boolean): Promise<Source[]> {
  const out: Source[] = []
  const { adapterFor } = await import('@/lib/channels/sync')
  const { data: channels } = await db.from('sales_channels').select('*').eq('account_id', cs.account_id).eq('status', 'ok').limit(20)
  for (const ch of channels ?? []) {
    let adapter
    try {
      adapter = adapterFor(ch as never, db as never)
    } catch {
      continue
    }
    if (!adapter.abandonedCarts) continue
    try {
      const carts = await adapter.abandonedCarts(new Date(Date.now() - 3 * 86400_000).toISOString())
      for (const cart of carts) out.push({ channelId: ch.id as string, source: String(ch.kind ?? 'channel'), store: (ch.name as string) || 'our store', cart })
    } catch (err) {
      console.warn('[carts] read failed', ch.id, err)
    }
  }
  if (advanced && cs.cart_website !== false) {
    const { data: orders } = await db
      .from('store_orders')
      .select('id, status, created_at, buyer_name, buyer_email, buyer_phone, currency, total, lines, store_token, provider, paid_at')
      .eq('account_id', cs.account_id)
      .gte('created_at', new Date(Date.now() - 7 * 86400_000).toISOString())
      .order('created_at', { ascending: true })
      .limit(400)
    const { data: acc } = await db.from('accounts').select('name').eq('id', cs.account_id).maybeSingle()
    const { buyerOrigin } = await import('@/lib/store/domains')
    const origin = await buyerOrigin(db, cs.account_id)
    const rows = (orders ?? []) as { id: string; status: string; created_at: string; buyer_name: string | null; buyer_email: string | null; buyer_phone: string | null; currency: string | null; total: number; lines: unknown; store_token: string | null; provider: string | null; paid_at: string | null }[]
    // A later paid order by the same buyer recovers an earlier unpaid one.
    const paidBy = new Map<string, { at: string; total: number }>()
    for (const o of rows) if (o.status === 'paid') for (const k of [cleanEmail(o.buyer_email), cleanPhone(o.buyer_phone ?? '')]) if (k) paidBy.set(k, { at: o.created_at, total: Number(o.total) })
    for (const o of rows) {
      if (o.status !== 'paid' && !isAbandoned(o)) continue
      if (!o.buyer_email && !o.buyer_phone) continue
      const cart = storeOrderCart(o, o.store_token ? `${origin}/c/${o.store_token}` : null)
      if (!cart.recovered) {
        const later = [cleanEmail(o.buyer_email), cleanPhone(o.buyer_phone ?? '')].map((k) => (k ? paidBy.get(k) : undefined)).find((p) => p && p.at > o.created_at)
        if (later) {
          cart.recovered = true
          cart.total = later.total || cart.total
        }
      }
      out.push({ channelId: null, source: 'website', store: (acc?.name as string) || 'our store', cart })
    }
  }
  return out
}

async function findRow(db: Db, accountId: string, src: Source): Promise<CartRow | null> {
  let q = db.from('cart_recoveries').select(CART_COLS).eq('account_id', accountId).eq('external_id', src.cart.id)
  q = src.channelId ? q.eq('channel_id', src.channelId) : q.is('channel_id', null)
  const { data, error } = await q.maybeSingle()
  if (error) {
    // Before migration 113.
    const { data: old } = await db.from('cart_recoveries').select('id, lead_id, status').eq('channel_id', src.channelId ?? '').eq('external_id', src.cart.id).maybeSingle()
    return (old as CartRow | null) ?? null
  }
  return (data as CartRow | null) ?? null
}

async function ingest(db: Db, cs: CartSettings, steps: CartStep[], src: Source, minTotal: number, advanced: boolean): Promise<string> {
  const { cart } = src
  const seen = await findRow(db, cs.account_id, src)
  const now = new Date().toISOString()

  if (cart.recovered) {
    if (!seen || seen.status === 'recovered') return 'skip'
    const patch: Record<string, unknown> = { status: 'recovered', updated_at: now }
    if (advanced) Object.assign(patch, { recovered_at: now, recovered_total: cart.total, next_at: null, events: withEvent(seen, { kind: 'recovered', text: `Paid ${cart.currency} ${cart.total.toFixed(2)}` }) })
    await db.from('cart_recoveries').update(patch).eq('id', seen.id)
    if (seen.lead_id) {
      await db.from('leads').update({ status: 'won', next_followup_at: null }).eq('id', seen.lead_id).not('status', 'in', '(won,lost)')
      await logActivity(db as never, { accountId: cs.account_id, leadId: seen.lead_id, kind: 'status', body: 'Finished the checkout. Marked won.' })
    }
    return 'recovered'
  }

  const name = [cart.firstName, cart.lastName].filter(Boolean).join(' ') || cart.email || 'Store visitor'
  const phone = cartPhone(cart.phone, cs.cart_default_dial)
  const email = cleanEmail(cart.email)
  const details = {
    source: src.source,
    buyer_name: name,
    email,
    phone,
    lines: cart.lines,
    checkout_url: cart.checkoutUrl,
    cart_at: cart.createdAt,
    total: cart.total,
    currency: cart.currency,
  }

  if (seen) {
    // Rows saved before the flow existed: fill in what the page needs.
    if (advanced && !seen.cart_at) {
      const step = seen.status === 'reminded' ? Math.min(1, steps.length) : firstStep(cart.createdAt, steps)
      await db.from('cart_recoveries').update({ ...details, step, next_at: dueAt(cart.createdAt, steps[step]), status: seen.status === 'new' ? 'open' : seen.status, events: [{ at: cart.createdAt, kind: 'abandoned' }] }).eq('id', seen.id)
    }
    return 'skip'
  }
  if (cart.total < minTotal) return 'skip'
  if (!advanced && Date.now() - new Date(cart.createdAt).getTime() < cs.cart_delay_hours * 3600_000) return 'wait'

  // Claim the cart first, so two runs never handle it twice.
  const step = firstStep(cart.createdAt, steps)
  const insert: Record<string, unknown> = { account_id: cs.account_id, channel_id: src.channelId, external_id: cart.id, total: cart.total, currency: cart.currency }
  if (advanced) Object.assign(insert, details, { status: 'open', step, next_at: dueAt(cart.createdAt, steps[step]), events: [{ at: cart.createdAt, kind: 'abandoned', text: `${cart.currency} ${cart.total.toFixed(2)} on ${src.store}` }] })
  const { data: claim, error: claimErr } = await db.from('cart_recoveries').insert(insert).select('id').single()
  if (claimErr || !claim) return 'skip'

  const summary = cartSummary(cart)
  const { data: lead, error } = await db
    .from('leads')
    .insert({
      account_id: cs.account_id,
      name,
      phone,
      email,
      source: 'website',
      source_detail: src.source === 'website' ? 'Abandoned checkout' : 'Abandoned cart',
      status: 'new',
      score: 'hot',
      interest: `Left in cart on ${src.store}: ${summary}`.slice(0, 500),
      value: cart.total || null,
      currency: cart.currency,
      request: { kind: 'cart', checkout_url: cart.checkoutUrl, lines: cart.lines.map((l) => ({ label: l.option ? `${l.name} (${l.option})` : l.name, qty: l.qty, unit: l.price })), total: cart.total, currency: cart.currency },
    })
    .select('id')
    .single()
  if (error || !lead) {
    await db.from('cart_recoveries').update({ status: 'failed', error: error?.message ?? 'lead not saved' }).eq('id', claim.id)
    return 'failed'
  }
  await db.from('cart_recoveries').update({ lead_id: lead.id, status: advanced ? 'open' : 'new' }).eq('id', claim.id)
  await logActivity(db as never, { accountId: cs.account_id, leadId: lead.id, kind: 'created', body: `Left a ${cart.currency} ${cart.total.toFixed(2)} cart on ${src.store}` })

  let note = !steps.length ? 'No recovery flow set: follow up by hand.' : step >= steps.length ? 'Cart is too old for the recovery flow.' : `Recovery flow: step 1 of ${steps.length} at ${new Date(dueAt(cart.createdAt, steps[step])!).toUTCString().slice(0, 22)} UTC.`
  if (!advanced) {
    const r = await legacyRemind(db, cs, cart, phone, name, lead.id)
    await db.from('cart_recoveries').update({ status: r.status, error: r.error, updated_at: now }).eq('id', claim.id)
    note = r.status === 'reminded' ? 'WhatsApp reminder sent.' : !phone ? 'No phone number: follow up by email.' : 'No reminder sent.'
  }
  await alertOwner({ accountId: cs.account_id, kind: 'order', title: `Cart left: ${cart.currency} ${cart.total.toFixed(2)} by ${name}`, message: `${summary}\n${note}`, click: '/store/orders/abandoned' })
  return advanced ? 'new' : 'legacy'
}

/** The single WhatsApp reminder used before migration 113. */
async function legacyRemind(db: Db, cs: CartSettings, cart: AbandonedCart, phone: string | null, name: string, leadId: string): Promise<{ status: 'reminded' | 'no_contact' | 'failed'; error: string | null }> {
  const fresh = Date.now() - new Date(cart.createdAt).getTime() < 48 * 3600_000
  if (!phone || !cs.cart_template || !fresh) return { status: 'no_contact', error: null }
  try {
    await sendWhatsApp(db, cs.account_id, { phone, name, leadId }, cs.cart_template, cs.cart_language, cart, '')
    return { status: 'reminded', error: null }
  } catch (err) {
    return { status: 'failed', error: err instanceof Error ? err.message : String(err) }
  }
}

async function sendWhatsApp(
  db: Db,
  accountId: string,
  to: { phone: string; name: string; leadId: string | null },
  template: string,
  language: string | null,
  cart: Pick<AbandonedCart, 'firstName' | 'checkoutUrl' | 'currency' | 'total'>,
  code: string,
) {
  const { resolveConversationByPhone } = await import('@/lib/whatsapp/resolve-conversation')
  const { sendMessageToConversation } = await import('@/lib/whatsapp/send-message')
  const { data: tpl } = await db.from('message_templates').select('body_text, language').eq('account_id', accountId).eq('name', template).maybeSingle()
  if (!tpl) throw new Error(`WhatsApp template "${template}" was not found`)
  const conv = await resolveConversationByPhone(db, accountId, to.phone, to.name)
  await sendMessageToConversation(db, accountId, {
    conversationId: conv.conversationId,
    messageType: 'template',
    templateName: template,
    templateLanguage: language || (tpl.language as string | undefined) || 'en',
    templateParams: cartTemplateParams((tpl.body_text as string | undefined) ?? '', cart, code),
  })
  if (to.leadId) {
    await db.from('leads').update({ contact_id: conv.contactId, status: 'contacted', last_contacted_at: new Date().toISOString() }).eq('id', to.leadId).in('status', ['new'])
    await logActivity(db as never, { accountId, leadId: to.leadId, kind: 'whatsapp', body: `Cart reminder sent (template ${template})` })
  }
}

async function sendEmail(db: Db, accountId: string, row: CartRow, step: Pick<CartStep, 'subject' | 'body' | 'code'>, store: string) {
  const { MAIL_ACCOUNT_COLS, sendMail } = await import('@/lib/mail/sync')
  const { data: box } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('account_id', accountId).order('created_at', { ascending: true }).limit(1).maybeSingle()
  if (!box) throw new Error('No mailbox connected: connect one in Mail')
  const v: FillVars = {
    name: (row.buyer_name ?? '').split(/\s+/)[0] || 'there',
    items: cartSummary({ lines: Array.isArray(row.lines) ? row.lines : [] }) || 'a few items',
    total: `${row.currency ?? 'USD'} ${Number(row.total ?? 0).toFixed(2)}`,
    link: row.checkout_url || '',
    code: step.code,
    store,
  }
  await sendMail(db, box as never, { to: [row.email!], cc: [], subject: fillText(step.subject || DEFAULT_EMAIL.subject, v), text: fillText(step.body || DEFAULT_EMAIL.body, v) }, null)
  if (row.lead_id) await logActivity(db as never, { accountId, leadId: row.lead_id, kind: 'email', body: `Cart reminder email sent: ${fillText(step.subject || DEFAULT_EMAIL.subject, v)}` })
}

async function storeName(db: Db, row: CartRow): Promise<string> {
  if (row.channel_id) {
    const { data } = await db.from('sales_channels').select('name').eq('id', row.channel_id).maybeSingle()
    if (data?.name) return data.name as string
  }
  const { data: acc } = await db.from('accounts').select('name').eq('id', row.account_id).maybeSingle()
  return (acc?.name as string) || 'our store'
}

/** Send one message for a cart. Throws a readable reason when it can't. */
export async function deliverStep(db: Db, row: CartRow, step: CartStep): Promise<void> {
  const cart = { firstName: (row.buyer_name ?? '').split(/\s+/)[0] || null, checkoutUrl: row.checkout_url, currency: row.currency ?? 'USD', total: Number(row.total ?? 0) }
  if (step.channel === 'whatsapp') {
    if (!row.phone) throw new Error('No phone number for this buyer')
    if (!step.template) throw new Error('No WhatsApp template chosen for this step')
    await sendWhatsApp(db, row.account_id, { phone: row.phone, name: row.buyer_name || 'Store visitor', leadId: row.lead_id }, step.template, step.language, cart, step.code)
  } else {
    if (!row.email) throw new Error('No email address for this buyer')
    await sendEmail(db, row.account_id, row, step, await storeName(db, row))
  }
}

async function runDue(db: Db, cs: CartSettings, steps: CartStep[]): Promise<number> {
  const now = new Date().toISOString()
  const { data } = await db
    .from('cart_recoveries')
    .select(CART_COLS)
    .eq('account_id', cs.account_id)
    .in('status', ['open', 'reminded', 'no_contact', 'failed'])
    .lte('next_at', now)
    .order('next_at', { ascending: true })
    .limit(40)
  let sent = 0
  for (const row of (data ?? []) as CartRow[]) {
    // Claim this step, so two runs never send it twice.
    const { data: claimed } = await db.from('cart_recoveries').update({ next_at: null }).eq('id', row.id).eq('step', row.step).not('next_at', 'is', null).select('id')
    if (!claimed?.length) continue
    const step = steps[row.step]
    const next = row.step + 1
    const patch: Record<string, unknown> = { step: next, next_at: row.cart_at ? dueAt(row.cart_at, steps[next]) : null, updated_at: new Date().toISOString() }
    if (!step) {
      await db.from('cart_recoveries').update(patch).eq('id', row.id)
      continue
    }
    try {
      await deliverStep(db, row, step)
      sent++
      Object.assign(patch, { status: 'reminded', last_sent_at: new Date().toISOString(), error: null, events: withEvent(row, { kind: 'sent', channel: step.channel, step: row.step + 1 }) })
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      const missing = /^No (phone|email)/.test(msg)
      Object.assign(patch, {
        status: row.status === 'reminded' ? 'reminded' : missing ? 'no_contact' : 'failed',
        error: msg.slice(0, 300),
        events: withEvent(row, { kind: missing ? 'skipped' : 'failed', channel: step.channel, step: row.step + 1, text: msg.slice(0, 200) }),
      })
    }
    await db.from('cart_recoveries').update(patch).eq('id', row.id)
  }
  return sent
}

/* ------------------------------------------------------------ page helpers */

export interface CartStats { carts: number; atRisk: number; recovered: number; recoveredValue: number; rate: number; reminded: number }
export function cartStats(rows: Pick<CartRow, 'status' | 'total' | 'recovered_total'>[]): CartStats {
  let atRisk = 0
  let recovered = 0
  let recoveredValue = 0
  let reminded = 0
  for (const r of rows) {
    if (r.status === 'recovered') {
      recovered++
      recoveredValue += Number(r.recovered_total ?? r.total ?? 0)
    } else if (r.status !== 'lost' && r.status !== 'stopped') atRisk += Number(r.total ?? 0)
    if (r.status === 'reminded') reminded++
  }
  return { carts: rows.length, atRisk, recovered, recoveredValue, reminded, rate: rows.length ? Math.round((recovered / rows.length) * 1000) / 10 : 0 }
}

export { withEvent as addCartEvent }
