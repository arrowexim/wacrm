// ============================================================
// Follow-up agent. Runs on a schedule (cron) for every account that
// switched it on:
//
// 1. Unpaid quotes: a polite reminder with the payment link after
//    `followup_first_hours` (free text, only while WhatsApp's 24-hour
//    window is open), then once more after `followup_second_hours`
//    (needs an approved template, since the window has closed).
//    Never more than two per quote; skipped once the buyer has replied
//    after the quote (a person or the bot is already talking to them).
//    When a message can't be sent, the agent makes a task for the owner.
// 2. Hot leads still "new" after 24 hours: a task to contact them.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import { engineSendTemplate, engineSendText } from '@/lib/automations/meta-send'

type Db = ReturnType<typeof supabaseAdmin>

const HOUR = 3600 * 1000
const WINDOW_HOURS = 24

export interface FollowupSettings {
  account_id: string
  followup_enabled: boolean
  followup_first_hours: number
  followup_second_hours: number
  followup_template: string | null
  followup_template_lang: string
}

export interface QuoteForFollowup {
  id: string
  total_usd: number
  payment_url: string | null
  sent_at: string | null
  created_at: string
  followups_sent: number
  contact_id: string | null
  conversation_id: string | null
  user_id: string | null
  contact: { name: string | null } | null
  conversation: { last_inbound_at: string | null } | null
}

export type FollowupAction =
  | { kind: 'skip'; reason: string }
  | { kind: 'text'; step: 1 | 2; text: string }
  | { kind: 'template'; step: 1 | 2 }
  | { kind: 'task'; step: 1 | 2; title: string }

const firstName = (n: string | null | undefined) => (n ?? '').trim().split(/\s+/)[0] || 'there'
const usd = (n: number) => `$${Number(n).toFixed(2)}`

export function reminderText(q: QuoteForFollowup, step: 1 | 2): string {
  const hi = `Hi ${firstName(q.contact?.name)}`
  const link = q.payment_url ? `\n\nYour secure payment link:\n${q.payment_url}` : ''
  return step === 1
    ? `${hi}, just checking you received your quote for ${usd(q.total_usd)}.${link}\n\nAny questions? Happy to help.`
    : `${hi}, a quick reminder about your quote for ${usd(q.total_usd)} - it's still reserved for you.${link}\n\nReply here if you'd like any changes.`
}

/** What to do for one unpaid quote right now (pure, for testing). */
export function decideQuoteFollowup(q: QuoteForFollowup, s: FollowupSettings, now: number): FollowupAction {
  if (!q.contact_id || !q.conversation_id) return { kind: 'skip', reason: 'no chat' }
  if (q.followups_sent >= 2) return { kind: 'skip', reason: 'done' }
  const sentAt = Date.parse(q.sent_at ?? q.created_at)
  const lastIn = q.conversation?.last_inbound_at ? Date.parse(q.conversation.last_inbound_at) : null
  if (lastIn !== null && lastIn > sentAt) return { kind: 'skip', reason: 'buyer replied' }
  const age = (now - sentAt) / HOUR
  const step: 1 | 2 | null =
    q.followups_sent === 0 && age >= s.followup_first_hours ? 1 : q.followups_sent <= 1 && age >= s.followup_second_hours ? 2 : null
  if (!step) return { kind: 'skip', reason: 'not due' }
  if (age > 14 * 24) return { kind: 'skip', reason: 'too old' }
  const windowOpen = lastIn !== null && (now - lastIn) / HOUR < WINDOW_HOURS - 0.5
  if (windowOpen) return { kind: 'text', step, text: reminderText(q, step) }
  if (s.followup_template) return { kind: 'template', step }
  return { kind: 'task', step, title: `Follow up ${q.contact?.name ?? 'buyer'}: unpaid quote ${usd(q.total_usd)}` }
}

export interface FollowupRunResult {
  accounts: number
  messages: number
  templates: number
  tasks: number
  errors: number
}

export async function runFollowups(db: Db, now = Date.now()): Promise<FollowupRunResult> {
  const out: FollowupRunResult = { accounts: 0, messages: 0, templates: 0, tasks: 0, errors: 0 }
  const { data: settings } = await db.from('sales_settings').select('*').eq('followup_enabled', true)
  for (const s of (settings ?? []) as FollowupSettings[]) {
    out.accounts++
    // Messages are attributed to the WhatsApp number's owner, like the bot.
    const { data: cfg } = await db.from('whatsapp_config').select('user_id').eq('account_id', s.account_id).limit(1).maybeSingle()
    const ownerId: string | null = cfg?.user_id ?? null
    const since = new Date(now - 15 * 24 * HOUR).toISOString()
    const { data: quotes } = await db
      .from('quotations')
      .select(
        'id, total_usd, payment_url, sent_at, created_at, followups_sent, contact_id, conversation_id, user_id, contact:contacts(name), conversation:conversations(last_inbound_at)',
      )
      .eq('account_id', s.account_id)
      .eq('status', 'sent')
      .lt('followups_sent', 2)
      .gte('created_at', since)
      .limit(200)

    for (const q of (quotes ?? []) as unknown as QuoteForFollowup[]) {
      let action = decideQuoteFollowup(q, s, now)
      if (action.kind === 'skip') continue
      const senderId = q.user_id ?? ownerId
      if (!senderId && action.kind !== 'task') {
        action = { kind: 'task', step: action.step, title: `Follow up ${q.contact?.name ?? 'buyer'}: unpaid quote ${usd(q.total_usd)}` }
      }
      // Claim the step first so overlapping runs can't double-send.
      const { data: claimed } = await db
        .from('quotations')
        .update({ followups_sent: action.step, last_followup_at: new Date(now).toISOString() })
        .eq('id', q.id)
        .eq('followups_sent', q.followups_sent)
        .select('id')
        .maybeSingle()
      if (!claimed) continue
      const base = {
        accountId: s.account_id,
        userId: senderId ?? '',
        conversationId: q.conversation_id!,
        contactId: q.contact_id!,
      }
      try {
        if (action.kind === 'text') {
          await engineSendText({ ...base, text: action.text })
          out.messages++
        } else if (action.kind === 'template') {
          try {
            await engineSendTemplate({
              ...base,
              templateName: s.followup_template!,
              language: s.followup_template_lang,
              params: [firstName(q.contact?.name)],
            })
          } catch {
            // Template may take no variables.
            await engineSendTemplate({ ...base, templateName: s.followup_template!, language: s.followup_template_lang })
          }
          out.templates++
        } else {
          await addAgentTask(db, s.account_id, action.title, { quotation_id: q.id, contact_id: q.contact_id })
          out.tasks++
        }
      } catch (err) {
        out.errors++
        console.warn('[followups] send failed, leaving a task:', err)
        await addAgentTask(db, s.account_id, `Follow up ${q.contact?.name ?? 'buyer'}: unpaid quote ${usd(q.total_usd)}`, {
          quotation_id: q.id,
          contact_id: q.contact_id,
        }).catch(() => {})
        out.tasks++
      }
    }

    // Hot leads nobody has picked up in 24 hours.
    const { data: hot } = await db
      .from('leads')
      .select('id, name, phone, contact_id')
      .eq('account_id', s.account_id)
      .eq('score', 'hot')
      .eq('status', 'new')
      .lt('created_at', new Date(now - 24 * HOUR).toISOString())
      .gte('created_at', since)
      .limit(100)
    for (const l of hot ?? []) {
      const { count } = await db.from('tasks').select('id', { count: 'exact', head: true }).eq('lead_id', l.id)
      if (count) continue
      await addAgentTask(db, s.account_id, `Contact hot lead ${l.name ?? l.phone ?? ''}`.trim(), {
        lead_id: l.id,
        contact_id: l.contact_id,
      })
      out.tasks++
    }
  }
  return out
}

async function addAgentTask(
  db: Db,
  accountId: string,
  title: string,
  links: { quotation_id?: string; lead_id?: string; contact_id?: string | null },
) {
  await db.from('tasks').insert({
    account_id: accountId,
    title: title.slice(0, 300),
    due_at: new Date().toISOString(),
    priority: 'high',
    source: 'followup_agent',
    ...links,
  })
}
