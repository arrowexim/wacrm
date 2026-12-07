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
  kind: 'form' | 'quote' | 'booking',
  priced?: ReturnType<typeof priceRequest>,
  extra: {
    summary?: string
    referral?: { leadId: string; name: string } | null
    booking?: Record<string, unknown>
    chat?: { conversationId: string; contactId: string } | null
  } = {},
): Promise<{ leadId: string; replied: boolean; replyError?: string }> {
  const accountId = cap.account_id
  const detail = extra.referral
    ? `Referral from ${extra.referral.name}`
    : extra.chat
      ? 'WhatsApp order form'
    : kind === 'quote'
      ? 'Get-a-quote page'
      : kind === 'booking'
        ? 'Booking'
        : 'Website form'
  const summary = extra.summary ?? (priced?.lines.length ? requestSummary(priced.lines) : null)
  const interest = [summary, sub.message].filter(Boolean).join(' · ').slice(0, 500) || null
  const value = priced && priced.total > 0 ? priced.total : null
  const request = {
    kind,
    page: sub.page,
    message: sub.message,
    lines: priced?.lines ?? [],
    total: priced?.total ?? null,
    currency: priced?.currency ?? cap.quote_currency,
    ...(extra.booking ? { booking: extra.booking } : {}),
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
        contact_id: extra.chat?.contactId ?? null,
        source: extra.referral ? 'referral' : extra.chat ? 'whatsapp' : 'website',
        source_detail: detail,
        referred_by: extra.referral?.leadId ?? null,
        status: 'new',
        score: kind === 'form' && !extra.referral ? 'warm' : 'hot',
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
    priority: kind === 'form' && !extra.referral ? 'default' : 'high',
    title:
      kind === 'quote'
        ? `Quote request from ${sub.name}`
        : kind === 'booking'
          ? `New booking: ${sub.name}`
          : extra.referral
            ? `Referral from ${extra.referral.name}: ${sub.name}`
            : `New enquiry from ${sub.name}`,
    message: [summary && `${summary}${value ? ` = ${priced?.currency} ${value.toFixed(2)}` : ''}`, sub.message, [sub.country, sub.phone ?? sub.email].filter(Boolean).join(' · ')]
      .filter(Boolean)
      .join('\n'),
    click: `/leads/${leadId}`,
  })

  if (extra.chat && summary) await confirmInChat(db, accountId, extra.chat.conversationId, sub.name, summary, priced)
  const reply = kind === 'booking' || extra.chat ? { replied: false } : await sendFirstReply(db, cap, { leadId, name: sub.name, phone: sub.phone })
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

/**
 * A referred lead was won: tell the owner to reward the buyer who sent
 * them, and note it on both leads. Runs once (activity marks it).
 */
export async function rewardReferrer(db: Db, accountId: string, leadId: string): Promise<void> {
  const { data: lead } = await db.from('leads').select('id, name, company, referred_by, value, currency').eq('id', leadId).eq('account_id', accountId).maybeSingle()
  if (!lead?.referred_by) return
  const { data: done } = await db.from('lead_activities').select('id').eq('lead_id', leadId).contains('meta', { referral_reward: true }).limit(1)
  if (done?.length) return
  const [{ data: ref }, { data: cap }] = await Promise.all([
    db.from('leads').select('id, name, company, phone').eq('id', lead.referred_by).maybeSingle(),
    db.from('lead_capture').select('referral_reward').eq('account_id', accountId).maybeSingle(),
  ])
  const who = (ref?.name || ref?.company || 'a buyer') as string
  const newBuyer = (lead.name || lead.company || 'Their friend') as string
  const reward = (cap?.referral_reward as string | null) || 'the reward you offer'
  await logActivity(db as never, { accountId, leadId, kind: 'other', body: `Won. Referred by ${who}: give them ${reward}.`, meta: { referral_reward: true } })
  if (ref?.id) await logActivity(db as never, { accountId, leadId: ref.id as string, kind: 'other', body: `${newBuyer} (their referral) just bought. Give them ${reward}.` })
  await alertOwner({
    accountId,
    kind: 'payment',
    title: `Reward ${who} for a referral`,
    message: `${newBuyer} bought${lead.value ? ` (${lead.currency ?? ''} ${Number(lead.value).toFixed(2)})` : ''}. ${who} referred them: give ${reward}.`,
    click: ref?.id ? `/leads/${ref.id}` : `/leads/${leadId}`,
  })
}

/** The buyer used the order form from a chat: confirm their picks back in that chat. */
async function confirmInChat(
  db: Db,
  accountId: string,
  conversationId: string,
  name: string,
  summary: string,
  priced?: ReturnType<typeof priceRequest>,
): Promise<void> {
  try {
    const { sendMessageToConversation } = await import('@/lib/whatsapp/send-message')
    const total = priced && priced.total > 0 ? `\nEstimate: ${priced.currency} ${priced.total.toFixed(2)} (shipping not included)` : ''
    await sendMessageToConversation(db, accountId, {
      conversationId,
      messageType: 'text',
      contentText: `Thank you ${name.split(/\s+/)[0]}! We got your order:\n${summary.split(', ').map((l) => `• ${l}`).join('\n')}${total}\nWe'll confirm it and send your payment link shortly.`,
    })
  } catch (err) {
    console.warn('[capture] chat confirmation failed', err)
  }
}
