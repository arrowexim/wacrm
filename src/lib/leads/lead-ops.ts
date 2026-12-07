// Server-side Leads v2 operations: AI read of one lead, buyer replies,
// and the follow-up reminders run every 30 minutes.

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { alertOwner } from '@/lib/sales/owner-alert'
import { CLOSED_STATUSES, LEAD_AI_PROMPT, leadContext, logActivity, parseLeadAi, type LeadAi, type LeadForAi } from './workflow'

type Db = ReturnType<typeof supabaseAdmin>

/** Recent WhatsApp messages with the lead's contact, oldest first. */
export async function leadMessages(db: Db, contactId: string | null, limit = 30) {
  if (!contactId) return []
  const { data: convs } = await db.from('conversations').select('id').eq('contact_id', contactId).limit(5)
  const ids = (convs ?? []).map((c) => c.id as string)
  if (!ids.length) return []
  const { data } = await db
    .from('messages')
    .select('sender_type, content_text, content_type, created_at')
    .in('conversation_id', ids)
    .order('created_at', { ascending: false })
    .limit(limit)
  return (data ?? [])
    .reverse()
    .map((m) => ({
      from: (m.sender_type === 'customer' ? 'buyer' : 'us') as 'buyer' | 'us',
      text: (m.content_text as string | null) ?? `[${m.content_type}]`,
      at: m.created_at as string,
    }))
}

/** Ask the account's AI to score the lead and draft the next reply. */
export async function runLeadAi(db: Db, accountId: string, leadId: string, userId?: string | null): Promise<LeadAi> {
  const { data: lead } = await db.from('leads').select('*').eq('id', leadId).eq('account_id', accountId).maybeSingle()
  if (!lead) throw new Error('Lead not found')
  const ai = await loadAiConfig(db, accountId, { requireActive: false })
  if (!ai) throw new Error('Add your AI key in Settings → AI to use the AI assistant.')
  const [{ data: acts }, messages] = await Promise.all([
    db.from('lead_activities').select('kind, body, created_at').eq('lead_id', leadId).order('created_at', { ascending: false }).limit(20),
    leadMessages(db, lead.contact_id as string | null),
  ])
  const facts = ai.systemPrompt ? `\n\nBusiness facts you may use (from the seller's assistant settings):\n${ai.systemPrompt.slice(0, 6000)}` : ''
  const r = await generateReply({
    config: ai,
    systemPrompt: LEAD_AI_PROMPT + facts,
    messages: [{ role: 'user', content: leadContext(lead as LeadForAi, acts ?? [], messages) }],
  })
  const read = parseLeadAi(r.text)
  if (!read) throw new Error('The AI answer could not be read. Try again.')
  const now = new Date().toISOString()
  await db
    .from('leads')
    .update({
      score: read.score,
      ai_reasons: read.reasons,
      ai_next_step: read.next_step,
      ai_draft: read.reply,
      ai_scored_at: now,
      updated_at: now,
    })
    .eq('id', leadId)
  await logActivity(db, {
    accountId,
    leadId,
    kind: 'ai',
    body: `Scored ${read.score}. Next: ${read.next_step}`,
    meta: { reasons: read.reasons },
    userId,
  })
  return read
}

/** A buyer with an open lead wrote on WhatsApp: stop reminders, note it. */
export async function markLeadReply(db: Db, args: { accountId: string; contactId: string; text: string }): Promise<void> {
  try {
    const { data: leads } = await db
      .from('leads')
      .select('id, status')
      .eq('account_id', args.accountId)
      .eq('contact_id', args.contactId)
      .limit(3)
    const now = new Date().toISOString()
    for (const l of leads ?? []) {
      if (CLOSED_STATUSES.has(l.status as string)) continue
      await db
        .from('leads')
        .update({ last_reply_at: now, last_activity_at: now, next_followup_at: null, updated_at: now })
        .eq('id', l.id)
      // Open follow-up reminders for this lead are no longer needed.
      await db
        .from('tasks')
        .update({ done_at: now, updated_at: now })
        .eq('lead_id', l.id)
        .eq('source', 'followup_agent')
        .is('done_at', null)
      await logActivity(db, { accountId: args.accountId, leadId: l.id as string, kind: 'reply', body: args.text.slice(0, 500) })
    }
  } catch (err) {
    console.warn('[leads] reply not recorded:', err)
  }
}

/**
 * Due follow-ups → one task per lead (with the AI's ready reply) and one
 * phone alert per run. The lead's schedule waits until the owner logs
 * the follow-up (which plans the next one) or the buyer replies.
 */
export async function runLeadFollowups(db: Db, now: Date = new Date()) {
  const { data: due } = await db
    .from('leads')
    .select('id, account_id, name, company, phone, interest, status, followup_step, ai_draft, contact_id')
    .lte('next_followup_at', now.toISOString())
    .not('status', 'in', '(won,lost)')
    .limit(200)
  const byAccount = new Map<string, string[]>()
  let created = 0
  for (const l of due ?? []) {
    const { data: open } = await db
      .from('tasks')
      .select('id')
      .eq('lead_id', l.id)
      .eq('source', 'followup_agent')
      .is('done_at', null)
      .limit(1)
    if (open?.length) continue
    const who = (l.name as string | null) || (l.company as string | null) || (l.phone as string | null) || 'lead'
    const step = Number(l.followup_step ?? 0)
    const { error } = await db.from('tasks').insert({
      account_id: l.account_id,
      title: `Follow up ${who}${step ? ` (no reply after ${step} message${step > 1 ? 's' : ''})` : ''}`.slice(0, 300),
      notes: l.ai_draft ? `Ready reply:\n${l.ai_draft}` : (l.interest as string | null)?.slice(0, 1000) ?? null,
      due_at: now.toISOString(),
      priority: step >= 2 ? 'high' : 'normal',
      lead_id: l.id,
      contact_id: l.contact_id,
      source: 'followup_agent',
    })
    if (error) continue
    created++
    byAccount.set(l.account_id as string, [...(byAccount.get(l.account_id as string) ?? []), who])
  }
  for (const [accountId, names] of byAccount) {
    await alertOwner({
      accountId,
      kind: 'followup',
      click: '/leads',
      title: `${names.length} lead${names.length > 1 ? 's' : ''} to follow up today`,
      message: names.slice(0, 6).join(', ') + (names.length > 6 ? ` and ${names.length - 6} more` : ''),
    })
  }
  return { due: due?.length ?? 0, tasks: created }
}

/**
 * Check open lead quotes for payment (PayPal). A paid quote marks the
 * lead won with the paid amount, stops follow-ups and alerts the owner.
 */
export async function syncLeadOffers(db: Db): Promise<number> {
  const { isPaymentLinkPaid } = await import('@/lib/sales/payment-link')
  const since = new Date(Date.now() - 60 * 24 * 3600 * 1000).toISOString()
  const { data: open } = await db
    .from('lead_offers')
    .select('id, account_id, lead_id, total, currency, payment_provider, payment_ref')
    .eq('status', 'sent')
    .not('payment_ref', 'is', null)
    .gte('created_at', since)
    .limit(200)
  let paid = 0
  for (const o of open ?? []) {
    const isPaid = await isPaymentLinkPaid(o.payment_provider as 'paypal' | 'wix', o.payment_ref as string)
    if (!isPaid) continue
    const now = new Date().toISOString()
    const { data: flipped } = await db.from('lead_offers').update({ status: 'paid', paid_at: now }).eq('id', o.id).eq('status', 'sent').select('id')
    if (!flipped?.length) continue
    paid++
    if (o.lead_id) {
      await db.from('leads').update({ status: 'won', value: o.total, currency: o.currency, next_followup_at: null }).eq('id', o.lead_id)
      await logActivity(db, { accountId: o.account_id as string, leadId: o.lead_id as string, kind: 'status', body: `Paid ${o.currency} ${Number(o.total).toFixed(2)}. Marked won.` })
      const { data: lead } = await db.from('leads').select('name, company').eq('id', o.lead_id).maybeSingle()
      await alertOwner({
        accountId: o.account_id as string,
        kind: 'payment',
        priority: 'high',
        title: `PAID ${o.currency} ${Number(o.total).toFixed(2)}`,
        message: `${lead?.name || lead?.company || 'A lead'} paid your quote.`,
        click: `/leads/${o.lead_id}`,
      })
    }
  }
  return paid
}
