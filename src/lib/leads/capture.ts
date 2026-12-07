// ============================================================
// Lead capture for any business: the public enquiry form (/f/<token>)
// and the get-a-quote page (/q/<token>), plus the instant first reply.
//
// Pure helpers (validation, pricing a request) are unit-tested; the
// save path creates or updates the lead, logs it, alerts the owner and
// sends the first WhatsApp reply (an approved template) when turned on.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { countryFromPhone } from './index'
import { logActivity } from './workflow'
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils'
import { alertOwner } from '@/lib/sales/owner-alert'

export interface Submission {
  name: string
  phone: string | null
  email: string | null
  company: string | null
  country: string | null
  message: string | null
  items: { variantId: string; qty: number }[]
  page: string | null
}

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '')

/** "+44 7700 900123" → "+447700900123"; null when it isn't a full international number. */
export function cleanPhone(raw: unknown): string | null {
  const s = str(raw, 40)
  if (!s) return null
  const withPlus = s.startsWith('+') ? s : s.startsWith('00') ? `+${s.slice(2)}` : `+${s}`
  const digits = parseInternationalPhone(withPlus)
  return digits ? `+${digits}` : null
}

export function cleanEmail(raw: unknown): string | null {
  const s = str(raw, 160).toLowerCase()
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(s) ? s : null
}

/**
 * Check a public submission. Returns the cleaned form or the first
 * problem, worded for the buyer. A filled honeypot ("website") is a bot.
 */
export function parseSubmission(body: unknown): { ok: true; value: Submission } | { ok: false; error: string; bot?: boolean } {
  const b = (body && typeof body === 'object' ? body : {}) as Record<string, unknown>
  if (str(b.website, 200)) return { ok: false, error: 'Thanks!', bot: true }
  const name = str(b.name, 120)
  if (!name) return { ok: false, error: 'Please enter your name.' }
  const rawPhone = str(b.phone, 40)
  const phone = cleanPhone(rawPhone)
  if (rawPhone && !phone) return { ok: false, error: 'Please enter your WhatsApp number with the country code, like +1 555 123 4567.' }
  const rawEmail = str(b.email, 160)
  const email = cleanEmail(rawEmail)
  if (rawEmail && !email) return { ok: false, error: 'Please check your email address.' }
  if (!phone && !email) return { ok: false, error: 'Please give a WhatsApp number or an email so we can reply.' }
  const items: Submission['items'] = []
  if (Array.isArray(b.items)) {
    for (const it of b.items.slice(0, 50)) {
      const o = (it && typeof it === 'object' ? it : {}) as Record<string, unknown>
      const variantId = str(o.variantId, 60)
      const qty = Math.floor(Number(o.qty))
      if (/^[0-9a-f-]{36}$/i.test(variantId) && qty > 0 && qty <= 100000) items.push({ variantId, qty })
    }
  }
  return {
    ok: true,
    value: {
      name,
      phone,
      email,
      company: str(b.company, 120) || null,
      country: str(b.country, 60) || null,
      message: str(b.message, 3000) || null,
      items,
      page: str(b.page, 300) || null,
    },
  }
}

export interface PriceVariant {
  id: string
  name: string
  price: number | null
  product: { name: string; price: number | null; price_currency: string | null; active: boolean }
}

export interface QuoteLine {
  variantId: string
  label: string
  qty: number
  unit: number | null
  total: number | null
}

/** Price a quote request from the catalogue. Unknown or inactive options are dropped. */
export function priceRequest(items: Submission['items'], variants: PriceVariant[]): { lines: QuoteLine[]; total: number; priced: boolean; currency: string } {
  const byId = new Map(variants.map((v) => [v.id, v]))
  const lines: QuoteLine[] = []
  let total = 0
  let priced = true
  let currency = 'USD'
  for (const it of items) {
    const v = byId.get(it.variantId)
    if (!v || !v.product.active) continue
    const unit = v.price ?? v.product.price
    const label = !v.name || v.name.toLowerCase() === 'default' ? v.product.name : `${v.product.name} - ${v.name}`
    currency = v.product.price_currency || currency
    if (unit == null || !(unit > 0)) priced = false
    const lineTotal = unit != null && unit > 0 ? Math.round(unit * it.qty * 100) / 100 : null
    if (lineTotal != null) total += lineTotal
    lines.push({ variantId: it.variantId, label, qty: it.qty, unit: unit != null && unit > 0 ? unit : null, total: lineTotal })
  }
  return { lines, total: Math.round(total * 100) / 100, priced, currency }
}

/** One readable line for the lead list: "3 × Raw wavy 16", 2 × …". */
export function requestSummary(lines: QuoteLine[]): string {
  return lines.map((l) => `${l.qty} × ${l.label}`).join(', ').slice(0, 480)
}

type Db = SupabaseClient

export interface CaptureSettings {
  account_id: string
  reply_enabled: boolean
  reply_template: string | null
  reply_language: string | null
  quote_currency: string
}

/**
 * Save a form or quote-page submission as a lead (or update the same
 * buyer's open lead from the last 7 days), alert the owner and send the
 * instant first reply.
 */
export async function saveCaptureLead(
  db: Db,
  cap: CaptureSettings,
  sub: Submission,
  kind: 'form' | 'quote',
  priced?: ReturnType<typeof priceRequest>,
): Promise<{ leadId: string; replied: boolean; replyError?: string }> {
  const accountId = cap.account_id
  const detail = kind === 'quote' ? 'Get-a-quote page' : 'Website form'
  const summary = priced?.lines.length ? requestSummary(priced.lines) : null
  const interest = [summary, sub.message].filter(Boolean).join(' · ').slice(0, 500) || null
  const value = priced && priced.total > 0 ? priced.total : null
  const request = {
    kind,
    page: sub.page,
    message: sub.message,
    lines: priced?.lines ?? [],
    total: priced?.total ?? null,
    currency: priced?.currency ?? cap.quote_currency,
    at: new Date().toISOString(),
  }

  // Same buyer again within a week → update that lead, don't add another.
  const since = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString()
  const ors = [sub.phone && `phone.eq.${sub.phone}`, sub.email && `email.eq.${sub.email}`].filter(Boolean).join(',')
  const { data: existing } = await db
    .from('leads')
    .select('id, status')
    .eq('account_id', accountId)
    .or(ors)
    .gte('created_at', since)
    .not('status', 'in', '(won,lost)')
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  let leadId: string
  if (existing) {
    leadId = existing.id as string
    await db
      .from('leads')
      .update({ request, ...(interest ? { interest } : {}), ...(value ? { value, currency: priced?.currency } : {}), source_detail: detail })
      .eq('id', leadId)
    await logActivity(db as never, { accountId, leadId, kind: 'other', body: `Sent the ${detail.toLowerCase()} again${summary ? `: ${summary}` : ''}`, meta: { kind } })
  } else {
    const { data, error } = await db
      .from('leads')
      .insert({
        account_id: accountId,
        name: sub.name,
        phone: sub.phone,
        email: sub.email,
        company: sub.company,
        country: sub.country || countryFromPhone(sub.phone),
        source: 'website',
        source_detail: detail,
        status: 'new',
        score: kind === 'quote' ? 'hot' : 'warm',
        interest,
        notes: sub.message,
        value,
        currency: priced?.currency ?? null,
        request,
      })
      .select('id')
      .single()
    if (error) throw new Error(error.message)
    leadId = data.id as string
    await logActivity(db as never, { accountId, leadId, kind: 'created', body: `From the ${detail.toLowerCase()}${summary ? `: ${summary}` : ''}`, meta: { kind, page: sub.page } })
  }

  await alertOwner({
    accountId,
    kind: 'lead',
    priority: kind === 'quote' ? 'high' : 'default',
    title: kind === 'quote' ? `Quote request from ${sub.name}` : `New enquiry from ${sub.name}`,
    message: [summary && `${summary}${value ? ` = ${priced?.currency} ${value.toFixed(2)}` : ''}`, sub.message, [sub.country, sub.phone ?? sub.email].filter(Boolean).join(' · ')]
      .filter(Boolean)
      .join('\n'),
    click: `/leads/${leadId}`,
  })

  const reply = await sendFirstReply(db, cap, { leadId, name: sub.name, phone: sub.phone })
  return { leadId, ...reply }
}

/**
 * The instant first reply: the business's approved WhatsApp template,
 * with the buyer's first name as {{1}} when the template has one.
 */
export async function sendFirstReply(
  db: Db,
  cap: CaptureSettings,
  lead: { leadId: string; name: string; phone: string | null },
): Promise<{ replied: boolean; replyError?: string }> {
  if (!cap.reply_enabled || !cap.reply_template || !lead.phone) return { replied: false }
  try {
    const { resolveConversationByPhone } = await import('@/lib/whatsapp/resolve-conversation')
    const { sendMessageToConversation } = await import('@/lib/whatsapp/send-message')
    const { data: tpl } = await db
      .from('message_templates')
      .select('body_text')
      .eq('account_id', cap.account_id)
      .eq('name', cap.reply_template)
      .maybeSingle()
    const needsName = /\{\{\s*1\s*\}\}/.test((tpl?.body_text as string | undefined) ?? '')
    const conv = await resolveConversationByPhone(db, cap.account_id, lead.phone, lead.name)
    await sendMessageToConversation(db, cap.account_id, {
      conversationId: conv.conversationId,
      messageType: 'template',
      templateName: cap.reply_template,
      templateLanguage: cap.reply_language || 'en',
      templateParams: needsName ? [lead.name.split(/\s+/)[0] || lead.name] : [],
    })
    const now = new Date().toISOString()
    await db.from('leads').update({ contact_id: conv.contactId, status: 'contacted', last_contacted_at: now }).eq('id', lead.leadId).eq('status', 'new')
    await db.from('leads').update({ contact_id: conv.contactId }).eq('id', lead.leadId).is('contact_id', null)
    await logActivity(db as never, { accountId: cap.account_id, leadId: lead.leadId, kind: 'whatsapp', body: `Instant reply sent (template ${cap.reply_template})` })
    return { replied: true }
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err)
    await logActivity(db as never, { accountId: cap.account_id, leadId: lead.leadId, kind: 'other', body: `Instant reply not sent: ${msg.slice(0, 200)}` })
    return { replied: false, replyError: msg }
  }
}
