// ============================================================
// Buyer agents. They only DRAFT messages into the approval queue
// (buyer_outbox); a person approves each one in the CRM before it is
// sent. Each agent is off until an admin turns it on.
//
//   Service agent  a buyer asks "where is my order?" → a reply with the
//                  order's stage and tracking link.
//   Review agent   some days after delivery → a thank-you asking for a
//                  review at the link the owner chose.
//   Marketing      the owner picks a buyer group and writes an offer →
//                  one draft per buyer (see /api/outbox/offers).
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { portalOrders, type PortalOrder, type PortalQuoteRow } from '@/lib/share'

type Db = ReturnType<typeof supabaseAdmin>

const ORDER_Q =
  /\b(where('?s| is)? (is )?(my|the) (order|package|parcel|shipment|hair)|track(ing)?( (number|id|link|code))?|order status|status of (my|the) order|has (it|my order) (been )?(shipped|sent|dispatched)|when will (it|my order|i get|i receive)|not (yet )?(received|arrived)|dispatch(ed)?|shipped yet|awb)\b/i

/** Does the buyer seem to be asking about an order they placed? */
export function isOrderQuestion(text: string | null | undefined): boolean {
  if (!text) return false
  return ORDER_Q.test(text.slice(0, 1000))
}

const first = (name: string | null | undefined) => (name ?? '').trim().split(/\s+/)[0] || ''
const hi = (name: string | null | undefined) => (first(name) ? `Hi ${first(name)}` : 'Hi')

export function orderStatusReply(name: string | null | undefined, o: PortalOrder): string {
  const what = o.items ? ` (${o.items})` : ''
  switch (o.stage) {
    case 'awaiting_payment':
      return `${hi(name)}, your order${what} is waiting for payment.${o.pay_url ? ` You can pay here: ${o.pay_url}` : ''} We ship as soon as it's paid.`
    case 'paid':
      return `${hi(name)}, we've received your payment for your order${what} and it's being prepared now. We'll send the tracking number as soon as it ships.`
    case 'shipped':
      return (
        `${hi(name)}, your order${what} has shipped` +
        (o.carrier ? ` with ${o.carrier}` : '') +
        '.' +
        (o.tracking_number ? ` Tracking number: ${o.tracking_number}.` : '') +
        (o.tracking_url ? ` Track it here: ${o.tracking_url}` : '')
      )
    case 'delivered':
      return `${hi(name)}, our records show your order${what} was delivered. If anything is missing or wrong, tell us here and we'll sort it out.`
    default:
      return `${hi(name)}, that order was cancelled. If you'd like to order again, just tell us what you need.`
  }
}

export function reviewRequest(name: string | null | undefined, url: string): string {
  return `${hi(name)}, thank you for your order! We hope you love the hair. If you have a minute, a short review would help us a lot: ${url}`
}

/** {name} in an offer becomes the buyer's first name (or nothing). */
export function fillOffer(template: string, name: string | null | undefined): string {
  const n = first(name)
  return template
    .replace(/\{name\}/gi, n)
    .replace(/\bHi ,/g, 'Hi,')
    .replace(/[ \t]{2,}/g, ' ')
    .trim()
}

/** WhatsApp lets a business send a free-form message only within 24 hours of the buyer's last message. */
export function inWhatsAppWindow(lastInboundAt: string | null | undefined, now = Date.now()): boolean {
  if (!lastInboundAt) return false
  return now - Date.parse(lastInboundAt) < 24 * 3_600_000 - 5 * 60_000
}

/** The order a status reply should talk about: the newest one that isn't cancelled. */
export function pickOrder(orders: PortalOrder[]): PortalOrder | null {
  return orders.find((o) => o.stage !== 'cancelled') ?? null
}

// ---------------- Cron ----------------

interface Settings {
  account_id: string
  service_on: boolean
  reviews_on: boolean
  review_url: string | null
  review_delay_days: number
}

async function queue(db: Db, row: { account_id: string; contact_id: string; conversation_id: string | null; kind: string; body: string; ref: string; reason: string }) {
  const { error } = await db.from('buyer_outbox').upsert(row, { onConflict: 'account_id,kind,ref', ignoreDuplicates: true })
  return !error
}

async function serviceAgent(db: Db, s: Settings): Promise<number> {
  const since = new Date(Date.now() - 2 * 3_600_000).toISOString()
  const { data: convs } = await db
    .from('conversations')
    .select('id, contact_id, last_inbound_at, contact:contacts(name)')
    .eq('account_id', s.account_id)
    .gte('last_inbound_at', since)
    .limit(200)
  let drafted = 0
  for (const c of convs ?? []) {
    const { data: msg } = await db
      .from('messages')
      .select('id, content_text, created_at')
      .eq('conversation_id', c.id)
      .eq('sender_type', 'customer')
      .order('created_at', { ascending: false })
      .limit(1)
      .maybeSingle()
    if (!msg || msg.created_at < since || !isOrderQuestion(msg.content_text)) continue
    const { data: quotes } = await db
      .from('quotations')
      .select('id, status, items, total_usd, payment_url, carrier, tracking_number, shipped_at, delivered_at, created_at, paid_at')
      .eq('account_id', s.account_id)
      .eq('contact_id', c.contact_id)
      .order('created_at', { ascending: false })
      .limit(10)
    const order = pickOrder(portalOrders((quotes ?? []) as PortalQuoteRow[]))
    if (!order) continue
    const name = (c.contact as { name?: string | null } | null)?.name ?? null
    if (
      await queue(db, {
        account_id: s.account_id,
        contact_id: c.contact_id,
        conversation_id: c.id,
        kind: 'order_status',
        body: orderStatusReply(name, order),
        ref: `msg:${msg.id}`,
        reason: `Asked: “${(msg.content_text ?? '').slice(0, 120)}”`,
      })
    )
      drafted++
  }
  return drafted
}

async function reviewAgent(db: Db, s: Settings): Promise<number> {
  if (!s.review_url) return 0
  const now = Date.now()
  const day = 86_400_000
  const deliveredBefore = new Date(now - s.review_delay_days * day).toISOString()
  const shippedBefore = new Date(now - (s.review_delay_days + 14) * day).toISOString()
  const floor = new Date(now - 120 * day).toISOString()
  const { data: quotes } = await db
    .from('quotations')
    .select('id, contact_id, delivered_at, shipped_at, contact:contacts(name)')
    .eq('account_id', s.account_id)
    .eq('status', 'paid')
    .not('contact_id', 'is', null)
    .gte('created_at', floor)
    .or(`delivered_at.lte.${deliveredBefore},and(delivered_at.is.null,shipped_at.lte.${shippedBefore})`)
    .limit(200)
  let drafted = 0
  for (const q of quotes ?? []) {
    const { data: conv } = await db.from('conversations').select('id').eq('account_id', s.account_id).eq('contact_id', q.contact_id).maybeSingle()
    const name = (q.contact as { name?: string | null } | null)?.name ?? null
    if (
      await queue(db, {
        account_id: s.account_id,
        contact_id: q.contact_id as string,
        conversation_id: conv?.id ?? null,
        kind: 'review',
        body: reviewRequest(name, s.review_url),
        ref: `quote:${q.id}`,
        reason: q.delivered_at ? `Delivered ${String(q.delivered_at).slice(0, 10)}` : `Shipped ${String(q.shipped_at).slice(0, 10)}`,
      })
    )
      drafted++
  }
  return drafted
}

/** Runs every 30 minutes from the sales cron. Drafts only; never sends. */
export async function runBuyerAgents(db: Db): Promise<{ order_status: number; review: number }> {
  const { data } = await db.from('buyer_agent_settings').select('account_id, service_on, reviews_on, review_url, review_delay_days').or('service_on.eq.true,reviews_on.eq.true')
  const out = { order_status: 0, review: 0 }
  for (const s of (data ?? []) as Settings[]) {
    try {
      if (s.service_on) out.order_status += await serviceAgent(db, s)
      if (s.reviews_on) out.review += await reviewAgent(db, s)
    } catch (err) {
      console.error('[buyer agents] account failed:', s.account_id, err)
    }
  }
  return out
}
