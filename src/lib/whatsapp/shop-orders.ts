// A cart a buyer sends from the WhatsApp catalog becomes a store order
// waiting for payment, and the owner is told. Never throws: a failure here
// must not stop the webhook.

import type { SupabaseClient } from '@supabase/supabase-js'
import { alertOwner } from '@/lib/sales/owner-alert'
import { orderNumber } from '@/lib/store/checkout'
import { orderLines, orderSummary, type WaOrder } from './shop'

export async function createWhatsAppOrder(
  db: SupabaseClient,
  o: { accountId: string; messageId: string; order: WaOrder; contact: { id: string; name: string | null; phone: string | null } },
): Promise<{ number: string } | null> {
  try {
    const ids = (o.order.product_items ?? []).map((x) => x.product_retailer_id).filter(Boolean).slice(0, 100)
    const names = new Map<string, { product: string; option: string; productId: string }>()
    if (ids.length) {
      const { data } = await db.from('product_variants').select('id, name, product_id, products(name)').eq('account_id', o.accountId).in('id', ids.filter((x) => /^[0-9a-f-]{36}$/i.test(x)))
      for (const v of (data ?? []) as unknown as { id: string; name: string; product_id: string; products: { name: string } | null }[]) {
        names.set(v.id, { product: v.products?.name ?? 'Product', option: v.name, productId: v.product_id })
      }
    }
    const { lines, pieces, total, currency } = orderLines(o.order, names)
    if (!lines.length) return null
    const number = orderNumber()
    const note = o.order.text ? `Buyer's note: ${o.order.text}`.slice(0, 1000) : 'Ordered from the WhatsApp catalog.'
    const { error } = await db.from('store_orders').insert({
      account_id: o.accountId,
      number,
      status: 'awaiting_payment',
      provider: 'whatsapp',
      currency,
      lines,
      pieces,
      subtotal: total,
      total,
      buyer_name: o.contact.name?.slice(0, 120) ?? null,
      buyer_phone: o.contact.phone?.slice(0, 40) ?? null,
      contact_id: o.contact.id,
      note,
      source_message_id: o.messageId,
      charged_currency: currency,
      charged_amount: total,
    })
    if (error) {
      // A redelivered webhook hits the unique index: the order already exists.
      if (!/duplicate|unique/i.test(error.message)) console.warn('[whatsapp shop] order not saved', error.message)
      return null
    }
    await alertOwner({
      accountId: o.accountId,
      kind: 'order',
      priority: 'high',
      title: `WhatsApp order ${number}: ${currency} ${total.toFixed(2)}`,
      message: `${o.contact.name ?? o.contact.phone ?? 'A buyer'} ordered from your WhatsApp catalog. ${orderSummary(lines, total, currency).replace(/^🛒 Order: /, '')}. Send them a payment link or bank details, then mark it paid in Orders.`,
      click: '/store/orders',
    }).catch(() => undefined)
    return { number }
  } catch (e) {
    console.warn('[whatsapp shop] order failed', e)
    return null
  }
}
