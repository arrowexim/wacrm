// ============================================================
// Cart recovery: carts left at checkout on a connected store become
// leads, and the buyer gets one WhatsApp reminder (an approved
// template: {{1}} = first name, {{2}} = their checkout link when the
// template has it). A cart that's later paid marks the lead won.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import type { AbandonedCart } from '@/lib/channels/types'
import { cleanPhone, cleanEmail } from './capture'
import { logActivity } from './workflow'
import { alertOwner } from '@/lib/sales/owner-alert'

type Db = SupabaseClient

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

export function cartSummary(c: AbandonedCart): string {
  return c.lines
    .map((l) => `${l.qty} × ${l.name}${l.option ? ` (${l.option})` : ''}`)
    .join(', ')
    .slice(0, 480)
}

/** Template params for the reminder, matching how many {{n}} the template has. */
export function cartTemplateParams(body: string, c: AbandonedCart): string[] {
  const n = Math.max(0, ...[...body.matchAll(/\{\{\s*(\d+)\s*\}\}/g)].map((m) => Number(m[1])))
  const values = [c.firstName || 'there', c.checkoutUrl || '', `${c.currency} ${c.total.toFixed(2)}`]
  return values.slice(0, Math.min(n, 3))
}

interface CartSettings {
  account_id: string
  cart_template: string | null
  cart_language: string | null
  cart_delay_hours: number
  cart_default_dial: string
}

/** Every 30 minutes, for businesses with cart recovery on. */
export async function runCartRecovery(db: Db): Promise<{ carts: number; reminded: number; recovered: number }> {
  const { adapterFor } = await import('@/lib/channels/sync')
  const totals = { carts: 0, reminded: 0, recovered: 0 }
  const { data: settings } = await db
    .from('lead_capture')
    .select('account_id, cart_template, cart_language, cart_delay_hours, cart_default_dial')
    .eq('cart_enabled', true)
    .limit(500)
  for (const cs of (settings ?? []) as CartSettings[]) {
    const { data: channels } = await db.from('sales_channels').select('*').eq('account_id', cs.account_id).eq('status', 'ok').limit(20)
    for (const ch of channels ?? []) {
      let adapter
      try {
        adapter = adapterFor(ch as never, db as never)
      } catch {
        continue
      }
      if (!adapter.abandonedCarts) continue
      let carts: AbandonedCart[]
      try {
        carts = await adapter.abandonedCarts(new Date(Date.now() - 3 * 24 * 3600 * 1000).toISOString())
      } catch (err) {
        console.warn('[carts] read failed', ch.id, err)
        continue
      }
      for (const cart of carts) {
        totals.carts++
        const r = await handleCart(db, cs, ch.id as string, (ch.name as string) || 'your store', cart)
        if (r === 'reminded') totals.reminded++
        if (r === 'recovered') totals.recovered++
      }
    }
  }
  return totals
}

async function handleCart(db: Db, cs: CartSettings, channelId: string, store: string, cart: AbandonedCart): Promise<string> {
  const { data: seen } = await db.from('cart_recoveries').select('id, lead_id, status').eq('channel_id', channelId).eq('external_id', cart.id).maybeSingle()

  // Paid later: mark it recovered, and the lead won.
  if (cart.recovered) {
    if (!seen || seen.status === 'recovered') return 'skip'
    await db.from('cart_recoveries').update({ status: 'recovered', updated_at: new Date().toISOString() }).eq('id', seen.id)
    if (seen.lead_id) {
      await db.from('leads').update({ status: 'won', next_followup_at: null }).eq('id', seen.lead_id).not('status', 'in', '(won,lost)')
      await logActivity(db as never, { accountId: cs.account_id, leadId: seen.lead_id as string, kind: 'status', body: 'Finished the checkout. Marked won.' })
    }
    return 'recovered'
  }
  if (seen) return 'skip'
  if (Date.now() - new Date(cart.createdAt).getTime() < cs.cart_delay_hours * 3600 * 1000) return 'wait'

  // Claim this cart first, so two runs never remind twice.
  const { data: claim, error: claimErr } = await db
    .from('cart_recoveries')
    .insert({ account_id: cs.account_id, channel_id: channelId, external_id: cart.id, total: cart.total, currency: cart.currency })
    .select('id')
    .single()
  if (claimErr || !claim) return 'skip'

  const name = [cart.firstName, cart.lastName].filter(Boolean).join(' ') || cart.email || 'Store visitor'
  const phone = cartPhone(cart.phone, cs.cart_default_dial)
  const email = cleanEmail(cart.email)
  const summary = cartSummary(cart)
  const { data: lead, error } = await db
    .from('leads')
    .insert({
      account_id: cs.account_id,
      name,
      phone,
      email,
      source: 'website',
      source_detail: 'Abandoned cart',
      status: 'new',
      score: 'hot',
      interest: `Left in cart on ${store}: ${summary}`.slice(0, 500),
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
  await logActivity(db as never, { accountId: cs.account_id, leadId: lead.id, kind: 'created', body: `Left a ${cart.currency} ${cart.total.toFixed(2)} cart on ${store}` })

  let status: 'reminded' | 'no_contact' | 'failed' = 'no_contact'
  let errMsg: string | null = null
  // A reminder only while the cart is fresh (2 days); older carts just become leads.
  const fresh = Date.now() - new Date(cart.createdAt).getTime() < 48 * 3600 * 1000
  if (phone && cs.cart_template && fresh) {
    try {
      const { resolveConversationByPhone } = await import('@/lib/whatsapp/resolve-conversation')
      const { sendMessageToConversation } = await import('@/lib/whatsapp/send-message')
      const { data: tpl } = await db.from('message_templates').select('body_text, language').eq('account_id', cs.account_id).eq('name', cs.cart_template).maybeSingle()
      const conv = await resolveConversationByPhone(db, cs.account_id, phone, name)
      await sendMessageToConversation(db, cs.account_id, {
        conversationId: conv.conversationId,
        messageType: 'template',
        templateName: cs.cart_template,
        templateLanguage: cs.cart_language || (tpl?.language as string | undefined) || 'en',
        templateParams: cartTemplateParams((tpl?.body_text as string | undefined) ?? '', cart),
      })
      await db.from('leads').update({ contact_id: conv.contactId, status: 'contacted', last_contacted_at: new Date().toISOString() }).eq('id', lead.id)
      await logActivity(db as never, { accountId: cs.account_id, leadId: lead.id, kind: 'whatsapp', body: `Cart reminder sent (template ${cs.cart_template})` })
      status = 'reminded'
    } catch (err) {
      errMsg = err instanceof Error ? err.message : String(err)
      status = 'failed'
      await logActivity(db as never, { accountId: cs.account_id, leadId: lead.id, kind: 'other', body: `Cart reminder not sent: ${errMsg.slice(0, 200)}` })
    }
  }
  await db.from('cart_recoveries').update({ lead_id: lead.id, status, error: errMsg, updated_at: new Date().toISOString() }).eq('id', claim.id)
  await alertOwner({
    accountId: cs.account_id,
    kind: 'order',
    title: `Cart left: ${cart.currency} ${cart.total.toFixed(2)} by ${name}`,
    message: `${summary}\n${status === 'reminded' ? 'WhatsApp reminder sent.' : !phone ? 'No phone number: follow up by email.' : !fresh ? 'Cart is over 2 days old: no reminder sent.' : status === 'failed' ? 'Reminder failed: see the lead.' : 'No reminder template set.'}`,
    click: `/leads/${lead.id}`,
  })
  return status
}
