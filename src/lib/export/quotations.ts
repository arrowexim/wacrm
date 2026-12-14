// ============================================================
// Quotations → orders.
//
//   createQuotation  price an order, create its payment link, save it
//   markQuotationPaid  (once) deduct stock, lock the day's FX rate and
//                      store revenue / cost / profit
//   syncOpenQuotations check PayPal / Wix for payments on open quotes
// ============================================================

import { quoteOrder, type OrderInput, type Quote } from '@/lib/sales/pricing'
import { createPaymentLink, isPaymentLinkPaid, type PaymentLinkResult } from '@/lib/sales/payment-link'
import { alertOwner, inboxLink } from '@/lib/sales/owner-alert'
import { orderProfit, stockNeeds } from './costing'
import { applyMove, hairVariantId, readyStockText } from '@/lib/inventory'
import { getInrPerUsd } from './fx'

// The service-role client; typed loosely so this module works with the
// same admin client the webhook path uses.
type Db = any // eslint-disable-line @typescript-eslint/no-explicit-any

export interface CreateQuotationArgs {
  db: Db
  accountId: string
  userId?: string | null
  contactId?: string | null
  conversationId?: string | null
  order: OrderInput
  source: 'manual' | 'bot'
  buyerLabel: string
}

export interface CreatedQuotation {
  id: string
  quote: Quote
  link: PaymentLinkResult | null
  linkErrors: string[]
}

export async function createQuotation(args: CreateQuotationArgs): Promise<CreatedQuotation> {
  const quote = quoteOrder(args.order) // throws QuoteError on bad input
  const goods = Math.round((quote.subtotal - quote.discount) * 100) / 100
  const { result, errors } = await createPaymentLink(quote, {
    title: `ARROW EXIM order - ${quote.pieces} pcs`,
    note: `Order for ${args.buyerLabel}.`,
    email: args.order.email ?? null,
  })
  const { data, error } = await args.db
    .from('quotations')
    .insert({
      account_id: args.accountId,
      user_id: args.userId ?? null,
      contact_id: args.contactId ?? null,
      conversation_id: args.conversationId ?? null,
      source: args.source,
      status: 'sent',
      sent_at: new Date().toISOString(),
      items: args.order.items,
      shipping: args.order.shipping,
      quote,
      total_usd: quote.total,
      goods_usd: goods,
      payment_provider: result?.provider ?? null,
      payment_ref: result?.reference ?? null,
      payment_url: result?.url ?? null,
    })
    .select('id')
    .single()
  if (error) throw new Error(`Could not save quotation: ${error.message}`)
  return { id: data.id, quote, link: result, linkErrors: errors }
}

/**
 * Mark a quotation paid exactly once: the status flip from 'sent' is the
 * lock, so two checks racing can't deduct stock twice.
 */
export async function markQuotationPaid(db: Db, accountId: string, quotationId: string): Promise<boolean> {
  const { data: claimed } = await db
    .from('quotations')
    .update({ status: 'paid', paid_at: new Date().toISOString() })
    .eq('id', quotationId)
    .eq('account_id', accountId)
    .eq('status', 'sent')
    .select('id, items, shipping, goods_usd, total_usd, contact_id, conversation_id')
    .maybeSingle()
  if (!claimed) return false

  const needs = stockNeeds({ items: claimed.items, shipping: claimed.shipping })
  let costInr = 0
  const short: { product: string; length: number; qty: number }[] = []
  for (const n of needs) {
    try {
      const variantId = await hairVariantId(db, accountId, n.product, n.length)
      const { data: before } = await db.from('product_variants').select('qty').eq('id', variantId).maybeSingle()
      const onHand = Number(before?.qty ?? 0)
      if (onHand < n.qty) short.push({ ...n, qty: n.qty - Math.max(0, onHand) })
      const unitCost = await applyMove(db, {
        accountId,
        variantId,
        qtyChange: -n.qty,
        reason: 'sale',
        quotationId,
      })
      costInr += unitCost * n.qty
    } catch (err) {
      console.error('[export] stock deduction failed:', err)
    }
  }

  const fx = await getInrPerUsd(db)
  const p = orderProfit(Number(claimed.goods_usd), fx.inr_per_usd, costInr)
  await db
    .from('quotations')
    .update({
      fx_inr_per_usd: fx.inr_per_usd,
      revenue_inr: p.revenue_inr,
      cost_inr: p.cost_inr,
      profit_inr: p.profit_inr,
      stock_deducted: true,
      stock_short: short.length ? short : null,
    })
    .eq('id', quotationId)

  await alertOwner({
    accountId,
    kind: 'payment',
    title: `PAID $${Number(claimed.total_usd).toFixed(0)} - profit Rs ${Math.round(p.profit_inr).toLocaleString('en-IN')}`,
    message:
      `Order paid. Goods $${Number(claimed.goods_usd).toFixed(2)} at Rs ${fx.inr_per_usd.toFixed(2)}/$ = Rs ${p.revenue_inr.toLocaleString('en-IN')}\n` +
      `Stock cost Rs ${p.cost_inr.toLocaleString('en-IN')}\nProfit Rs ${p.profit_inr.toLocaleString('en-IN')}` +
      (short.length ? `\nSTOCK SHORT: ${short.map((s) => `${s.qty} x ${s.product} ${s.length}"`).join(', ')}` : '') +
      `\nMade in 3-4 working days, then 5-7 days delivery by DHL / FedEx.`,
    priority: 'high',
    click: claimed.conversation_id ? inboxLink(claimed.conversation_id) : 'https://crm.arrowexim.com/export',
  })
  return true
}

/** Check open quotations (last 60 days) for payment. Returns how many became paid. */
export async function syncOpenQuotations(db: Db, accountId: string): Promise<number> {
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString()
  const { data: open } = await db
    .from('quotations')
    .select('id, payment_provider, payment_ref')
    .eq('account_id', accountId)
    .eq('status', 'sent')
    .not('payment_ref', 'is', null)
    .gte('created_at', since)
    .limit(50)
  let paid = 0
  for (const q of open ?? []) {
    const isPaid = await isPaymentLinkPaid(q.payment_provider, q.payment_ref)
    if (isPaid && (await markQuotationPaid(db, accountId, q.id))) paid++
  }
  return paid
}

/** Short list of ready stock for the bot, e.g. "wavy_1b: 18" x12, 20" x4". */
export async function readyStockSummary(db: Db, accountId: string): Promise<string | null> {
  return readyStockText(db, accountId)
}
