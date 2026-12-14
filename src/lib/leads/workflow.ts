// ============================================================
// Leads v2: timeline, AI read and follow-up schedule.
//
// Follow-ups: after you contact a lead, OrchidBird reminds you again after
// 2, 5 and 10 days until the buyer replies, the lead is won/lost, or you
// stop it. Each reminder is a task + a "Follow up today" mark with a
// ready reply the AI wrote; sending is one tap (WhatsApp or email).
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'
import type { LeadScore } from './index'

type Db = ReturnType<typeof supabaseAdmin>

export type ActivityKind = 'created' | 'status' | 'note' | 'call' | 'whatsapp' | 'email' | 'followup' | 'ai' | 'reply' | 'task' | 'other'

export const FOLLOWUP_DAYS = [2, 5, 10]
const DAY = 24 * 3600_000

/** When to follow up after contact number `step` (0 = first contact). Null = stop. */
export function nextFollowup(step: number, from: Date = new Date()): Date | null {
  const days = FOLLOWUP_DAYS[step]
  return days === undefined ? null : new Date(from.getTime() + days * DAY)
}

export const CLOSED_STATUSES = new Set(['won', 'lost'])

export async function logActivity(
  db: Db,
  a: { accountId: string; leadId: string; kind: ActivityKind; body?: string | null; meta?: Record<string, unknown>; userId?: string | null },
): Promise<void> {
  const { error } = await db.from('lead_activities').insert({
    account_id: a.accountId,
    lead_id: a.leadId,
    kind: a.kind,
    body: a.body ? a.body.slice(0, 4000) : null,
    meta: a.meta ?? {},
    created_by: a.userId ?? null,
  })
  if (error) console.warn('[leads] activity not saved:', error.message)
}

/**
 * The owner contacted the buyer (WhatsApp, email, call, follow-up).
 * Moves a New lead to Contacted and schedules the next reminder.
 */
export function afterContactPatch(
  lead: { status: string; followup_step: number | null },
  now: Date = new Date(),
): Record<string, unknown> {
  const step = (lead.followup_step ?? 0) + 1
  const next = CLOSED_STATUSES.has(lead.status) ? null : nextFollowup(step - 1, now)
  return {
    last_contacted_at: now.toISOString(),
    last_activity_at: now.toISOString(),
    followup_step: step,
    next_followup_at: next ? next.toISOString() : null,
    ...(lead.status === 'new' ? { status: 'contacted' } : {}),
    updated_at: now.toISOString(),
  }
}

// ---------------- AI read ----------------

export interface LeadAi {
  score: LeadScore
  reasons: string[]
  next_step: string
  reply: string
}

export const LEAD_AI_PROMPT = `You are the sales assistant of an export business. You read one sales lead (a possible buyer) and decide how good it is and what the seller should do next.

Score:
- hot: clear buying intent with a quantity or budget, wholesale/business buyer, asked for price/MOQ/sample/payment, or replied recently.
- warm: real interest but vague (no quantity), or a retail single-piece buyer.
- cold: no real request, spam-like, unreachable, or silent for a long time after follow-ups.

Then write the next step (one short sentence the seller can act on today) and a ready-to-send reply to the buyer:
- in the buyer's own language when their messages show it, otherwise English;
- short (WhatsApp style, 2-6 lines), warm, specific to what they asked;
- answer with the business facts given below when they cover the question; never invent prices, stock or policies not given; if a price is needed and not given, ask one clear question instead (e.g. which lengths and quantity);
- end with one clear next step (e.g. "Shall I send the price list?").

Reply with ONLY one JSON object:
{"score": "hot"|"warm"|"cold", "reasons": [2-4 short reasons], "next_step": string, "reply": string}`

export function parseLeadAi(raw: string): LeadAi | null {
  const m = raw.match(/\{[\s\S]*\}/)
  if (!m) return null
  try {
    const j = JSON.parse(m[0]) as Partial<LeadAi>
    const score = j.score === 'hot' || j.score === 'warm' || j.score === 'cold' ? j.score : null
    if (!score || typeof j.next_step !== 'string' || typeof j.reply !== 'string') return null
    return {
      score,
      reasons: Array.isArray(j.reasons) ? j.reasons.filter((r): r is string => typeof r === 'string').map((r) => r.slice(0, 160)).slice(0, 4) : [],
      next_step: j.next_step.slice(0, 300),
      reply: j.reply.slice(0, 1500),
    }
  } catch {
    return null
  }
}

export interface LeadForAi {
  name: string | null
  company: string | null
  country: string | null
  source: string
  status: string
  interest: string | null
  notes: string | null
  value: number | null
  currency: string | null
  created_at: string
  last_contacted_at: string | null
  last_reply_at: string | null
  followup_step: number | null
}

/** The text the AI reads: the lead, its timeline and recent chat. */
export function leadContext(
  lead: LeadForAi,
  activities: { kind: string; body: string | null; created_at: string }[],
  messages: { from: 'buyer' | 'us'; text: string; at: string }[],
  today: Date = new Date(),
): string {
  const days = (s: string | null) => (s ? Math.floor((today.getTime() - new Date(s).getTime()) / DAY) : null)
  const lines = [
    `Today: ${today.toISOString().slice(0, 10)}`,
    `Lead: ${lead.name ?? 'unknown name'}${lead.company ? ` (${lead.company})` : ''}, country ${lead.country ?? 'unknown'}, from ${lead.source}.`,
    `Status: ${lead.status}. Created ${days(lead.created_at)} days ago.` +
      (lead.last_contacted_at ? ` Last contacted ${days(lead.last_contacted_at)} days ago.` : ' Not contacted yet.') +
      (lead.last_reply_at ? ` Buyer last replied ${days(lead.last_reply_at)} days ago.` : '') +
      (lead.followup_step ? ` Follow-ups sent: ${lead.followup_step}.` : ''),
    lead.value ? `Deal value: ${lead.currency ?? ''} ${lead.value}` : '',
    `What they asked: ${lead.interest ?? '(nothing recorded)'}`,
    lead.notes ? `Seller notes: ${lead.notes}` : '',
  ]
  if (messages.length) {
    lines.push('', 'Recent WhatsApp messages (oldest first):')
    for (const m of messages.slice(-15)) lines.push(`${m.from === 'buyer' ? 'Buyer' : 'Seller'} (${m.at.slice(0, 10)}): ${m.text.slice(0, 400)}`)
  }
  const acts = activities.filter((a) => a.kind !== 'ai').slice(0, 10)
  if (acts.length) {
    lines.push('', 'Timeline (newest first):')
    for (const a of acts) lines.push(`${a.created_at.slice(0, 10)} ${a.kind}${a.body ? `: ${a.body.slice(0, 200)}` : ''}`)
  }
  return lines.filter((l) => l !== '').join('\n')
}

/** Phone digits for links. */
export const phoneDigits = (p: string | null | undefined) => (p ?? '').replace(/\D/g, '')

/** mailto: link with the AI's reply. */
export function mailtoHref(email: string, subject: string, body: string): string {
  return `mailto:${email.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`
}
