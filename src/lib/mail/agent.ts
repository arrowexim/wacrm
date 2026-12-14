// Agentic Mail: AI agents that work a connected mailbox. For each new email
// an agent sorts it (category, priority, one-line summary), writes a reply
// in the business's voice, then either leaves it in Review or sends it on
// its own, but only when every rule the business set allows it.

import type { SupabaseClient } from '@supabase/supabase-js'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import type { AiConfig } from '@/lib/ai/types'
import { sendMail, MAIL_ACCOUNT_COLS, type MailAccountRow } from './sync'

export const TONES = ['friendly', 'formal', 'short', 'warm', 'sales'] as const
export type Tone = (typeof TONES)[number]
export const CATEGORIES = ['lead', 'order', 'support', 'quote', 'invoice', 'partner', 'newsletter', 'other'] as const
export type Category = (typeof CATEGORIES)[number]

export interface AgentRules {
  /** Only reply on its own to people already in Contacts. */
  knownOnly: boolean
  /** Only reply on its own to these domains (empty: any). */
  allowDomains: string[]
  /** Never send on its own when the email mentions these words: leave for review. */
  reviewWords: string[]
  /** Never touch mail from these addresses or domains. */
  ignore: string[]
  /** Most emails it may send on its own each day. */
  maxPerDay: number
  /** Send on its own only between these hours (0-23), in the time zone. */
  hoursFrom: number
  hoursTo: number
  timeZone: string
  /** Least confidence (0-1) to send on its own. */
  minConfidence: number
  /** Categories it may answer on its own. */
  autoCategories: Category[]
}

export const DEFAULT_RULES: AgentRules = {
  knownOnly: false,
  allowDomains: [],
  reviewWords: ['refund', 'complaint', 'legal', 'lawyer', 'chargeback', 'cancel', 'urgent', 'discount'],
  ignore: [],
  maxPerDay: 25,
  hoursFrom: 8,
  hoursTo: 20,
  timeZone: 'Asia/Kolkata',
  minConfidence: 0.8,
  autoCategories: ['lead', 'quote', 'support', 'order'],
}

const words = (v: unknown, max: number, each: number) =>
  (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[,\n]+/) : [])
    .map((x) => String(x).trim().toLowerCase().slice(0, each))
    .filter(Boolean)
    .slice(0, max)
const int = (v: unknown, lo: number, hi: number, d: number) => {
  const n = Math.round(Number(v))
  return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : d
}

export function cleanRules(raw: unknown): AgentRules {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>
  let tz = typeof r.timeZone === 'string' ? r.timeZone.slice(0, 60) : DEFAULT_RULES.timeZone
  try {
    new Intl.DateTimeFormat('en', { timeZone: tz })
  } catch {
    tz = DEFAULT_RULES.timeZone
  }
  const conf = Number(r.minConfidence)
  return {
    knownOnly: r.knownOnly === true,
    allowDomains: words(r.allowDomains, 50, 120).map((d) => d.replace(/^@/, '')),
    reviewWords: r.reviewWords === undefined ? DEFAULT_RULES.reviewWords : words(r.reviewWords, 60, 40),
    ignore: words(r.ignore, 100, 254),
    maxPerDay: int(r.maxPerDay, 0, 500, DEFAULT_RULES.maxPerDay),
    hoursFrom: int(r.hoursFrom, 0, 23, DEFAULT_RULES.hoursFrom),
    hoursTo: int(r.hoursTo, 1, 24, DEFAULT_RULES.hoursTo),
    timeZone: tz,
    minConfidence: Number.isFinite(conf) ? Math.min(1, Math.max(0.5, conf)) : DEFAULT_RULES.minConfidence,
    autoCategories: Array.isArray(r.autoCategories)
      ? (r.autoCategories.filter((c) => (CATEGORIES as readonly string[]).includes(String(c))) as Category[])
      : DEFAULT_RULES.autoCategories,
  }
}

/** Agents per plan, like the big mail suites: more agents and self-sending on higher plans. */
export interface AgentLimits { agents: number; auto: boolean; plan: string }
export function agentLimits(plan: string | null, status: string | null, owner = false): AgentLimits {
  if (owner || status === 'comped') return { agents: 25, auto: true, plan: 'Owner' }
  if (status === 'trialing' || !plan) return { agents: 3, auto: true, plan: 'Trial' }
  if (plan === 'pro') return { agents: 10, auto: true, plan: 'Pro' }
  if (plan === 'growth') return { agents: 3, auto: true, plan: 'Growth' }
  return { agents: 1, auto: false, plan: 'Starter' }
}

/** Mail no agent should answer: bounces, no-reply senders, bulk lists. */
export function isMachineMail(from: string | null | undefined, subject: string | null | undefined): boolean {
  const f = (from ?? '').toLowerCase()
  if (!f) return true
  if (/(^|[.+_-])(no-?reply|do-?not-?reply|mailer-daemon|postmaster|bounce[s]?|notifications?|alerts?|newsletter)@/.test(f)) return true
  if (/^(no-?reply|noreply|mailer-daemon|postmaster|bounce)/.test(f)) return true
  return /^(undeliverable|delivery status notification|out of office|automatic reply|auto-?reply)/i.test((subject ?? '').trim())
}

export interface Triage {
  category: Category
  priority: 'high' | 'normal' | 'low'
  summary: string
  needsReply: boolean
  reply: string
  confidence: number
}

/** Pull the JSON object out of a model answer, tolerating code fences or extra words. */
export function parseTriage(raw: string): Triage | null {
  const s = raw.indexOf('{')
  const e = raw.lastIndexOf('}')
  if (s < 0 || e <= s) return null
  let j: Record<string, unknown>
  try {
    j = JSON.parse(raw.slice(s, e + 1))
  } catch {
    return null
  }
  const cat = String(j.category ?? 'other').toLowerCase()
  const pri = String(j.priority ?? 'normal').toLowerCase()
  const conf = Number(j.confidence)
  return {
    category: ((CATEGORIES as readonly string[]).includes(cat) ? cat : 'other') as Category,
    priority: pri === 'high' || pri === 'low' ? pri : 'normal',
    summary: String(j.summary ?? '').replace(/\s+/g, ' ').trim().slice(0, 300),
    needsReply: j.needs_reply !== false && j.needsReply !== false,
    reply: String(j.reply ?? '').trim().slice(0, 20_000),
    confidence: Number.isFinite(conf) ? Math.min(1, Math.max(0, conf)) : 0,
  }
}

const TONE_HINT: Record<Tone, string> = {
  friendly: 'friendly and clear',
  formal: 'formal and polite',
  short: 'very short: two to four sentences',
  warm: 'warm and personal',
  sales: 'helpful and gently persuasive, ending with one clear next step',
}

export interface AgentRow {
  id: string
  account_id: string
  mail_account_id: string
  name: string
  role: string
  tone: Tone
  mode: 'review' | 'auto'
  from_name: string | null
  rules: unknown
  enabled: boolean
}

export interface InboundMsg {
  id: string
  account_id: string
  mail_account_id: string
  from_addr: string | null
  from_name: string | null
  subject: string | null
  body_text: string | null
  snippet: string | null
  message_id: string | null
  thread_key: string | null
  contact_id: string | null
  cc_addrs: { address: string }[] | null
}

function agentPrompt(agent: AgentRow, business: string | null): string {
  return [
    `You are "${agent.name}", an email agent for a business${business ? ` (${business})` : ''}.`,
    agent.role ? `Your job, in the owner's words: ${agent.role}` : 'Your job: answer customer emails helpfully.',
    'Read the email and answer ONLY with one JSON object, no other text:',
    '{"category":"lead|order|support|quote|invoice|partner|newsletter|other","priority":"high|normal|low","summary":"one short line","needs_reply":true,"reply":"the full reply text","confidence":0.0}',
    `Write the reply ${TONE_HINT[agent.tone] ?? TONE_HINT.friendly}, in the same language as the email. Plain text, no subject line, no signature (it is added for you).`,
    'Never invent prices, stock, dates, discounts or promises that are not in your instructions. If you are not sure, say you will confirm, and set confidence low.',
    'confidence is how sure you are that the reply is correct and safe to send without a person checking it (0 to 1).',
    'needs_reply is false for newsletters, receipts, notifications and mail that needs no answer.',
  ].join('\n')
}

/** Run one agent on one email: returns the AI's sorting and reply. */
export async function triage(config: AiConfig, agent: AgentRow, m: InboundMsg, thread: string, business: string | null): Promise<Triage | null> {
  const email = [
    `From: ${m.from_name ? `${m.from_name} <${m.from_addr}>` : m.from_addr}`,
    `Subject: ${m.subject ?? ''}`,
    '',
    (m.body_text ?? m.snippet ?? '').slice(0, 12_000),
    thread ? `\n--- Earlier in this conversation ---\n${thread.slice(0, 6000)}` : '',
  ].join('\n')
  const out = await generateReply({ config, systemPrompt: agentPrompt(agent, business), messages: [{ role: 'user', content: email }], maxTokens: 1500 })
  return parseTriage(out.text ?? '')
}

function hourIn(tz: string, now: Date): number {
  const h = new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', hourCycle: 'h23' }).format(now)
  return Number(h) % 24
}

/** Decide whether a reply may go out on its own. Returns null when it may, or the reason it waits for review. */
export function autoSendBlock(args: {
  agent: Pick<AgentRow, 'mode'>
  rules: AgentRules
  planAuto: boolean
  t: Triage
  from: string
  text: string
  known: boolean
  sentToday: number
  now: Date
}): string | null {
  const { agent, rules, planAuto, t, from, text, known, sentToday, now } = args
  if (agent.mode !== 'auto') return 'This agent writes drafts for review.'
  if (!planAuto) return 'Your plan keeps replies for review. Upgrade to let agents send on their own.'
  if (!t.reply) return 'No reply was written.'
  if (t.confidence < rules.minConfidence) return `The agent was ${Math.round(t.confidence * 100)}% sure; it needs ${Math.round(rules.minConfidence * 100)}% to send on its own.`
  if (!rules.autoCategories.includes(t.category)) return `It is a ${t.category} email, which you keep for review.`
  if (rules.knownOnly && !known) return 'The sender is not in your contacts yet.'
  const domain = from.split('@')[1] ?? ''
  if (rules.allowDomains.length && !rules.allowDomains.some((d) => domain === d || domain.endsWith(`.${d}`))) return `${domain} is not on the allowed list.`
  const hay = text.toLowerCase()
  const word = rules.reviewWords.find((w) => w && hay.includes(w))
  if (word) return `It mentions "${word}", which you always check yourself.`
  if (sentToday >= rules.maxPerDay) return `It already sent ${sentToday} today (your limit).`
  const h = hourIn(rules.timeZone, now)
  const open = rules.hoursFrom < rules.hoursTo ? h >= rules.hoursFrom && h < rules.hoursTo : h >= rules.hoursFrom || h < rules.hoursTo
  if (!open) return `Outside sending hours (${rules.hoursFrom}:00 to ${rules.hoursTo}:00).`
  return null
}

const ignored = (rules: AgentRules, from: string) => {
  const d = from.split('@')[1] ?? ''
  return rules.ignore.some((x) => x === from || x === d || x === `@${d}` || d.endsWith(`.${x.replace(/^@/, '')}`))
}

async function threadText(db: SupabaseClient, m: InboundMsg): Promise<string> {
  if (!m.thread_key) return ''
  const { data } = await db
    .from('mail_messages')
    .select('direction, from_addr, body_text, snippet, sent_at')
    .eq('mail_account_id', m.mail_account_id)
    .eq('thread_key', m.thread_key)
    .neq('id', m.id)
    .order('sent_at', { ascending: false })
    .limit(4)
  return (data ?? [])
    .reverse()
    .map((x) => `${x.direction === 'out' ? 'We wrote' : `${x.from_addr} wrote`}: ${String(x.body_text ?? x.snippet ?? '').slice(0, 1500)}`)
    .join('\n\n')
}

/**
 * Work new inbound mail for one mailbox. Each email is handled once (agent_seen).
 * Returns counts for the cron log.
 */
export async function runMailAgents(db: SupabaseClient, box: MailAccountRow, budgetMs: number): Promise<{ drafted: number; sent: number; skipped: number; error?: string }> {
  const started = Date.now()
  const res = { drafted: 0, sent: 0, skipped: 0 } as { drafted: number; sent: number; skipped: number; error?: string }
  const { data: agents } = await db.from('mail_agents').select('id, account_id, mail_account_id, name, role, tone, mode, from_name, rules, enabled').eq('mail_account_id', box.id).eq('enabled', true).order('created_at').limit(1)
  const agent = (agents?.[0] ?? null) as AgentRow | null
  if (!agent) return res
  const config = await loadAiConfig(db, box.account_id).catch(() => null)
  if (!config) return { ...res, error: 'AI is not set up (Settings → AI).' }
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString()
  const { data: todo } = await db
    .from('mail_messages')
    .select('id, account_id, mail_account_id, from_addr, from_name, subject, body_text, snippet, message_id, thread_key, contact_id, cc_addrs')
    .eq('mail_account_id', box.id)
    .eq('direction', 'in')
    .eq('agent_seen', false)
    .gte('sent_at', since)
    .order('sent_at')
    .limit(8)
  if (!todo?.length) return res

  const rules = cleanRules(agent.rules)
  const { data: bill } = await db.from('account_billing').select('plan, status').eq('account_id', box.account_id).maybeSingle()
  const limits = agentLimits((bill?.plan as string | null) ?? null, (bill?.status as string | null) ?? null)
  const { data: acct } = await db.from('accounts').select('name').eq('id', box.account_id).maybeSingle()
  const business = (acct?.name as string | undefined) ?? null
  const dayStart = new Date(Date.now() - 86_400_000).toISOString()
  const { count } = await db.from('mail_drafts').select('id', { count: 'exact', head: true }).eq('agent_id', agent.id).eq('auto_sent', true).gte('created_at', dayStart)
  let sentToday = count ?? 0

  for (const m of todo as InboundMsg[]) {
    if (Date.now() - started > budgetMs - 20_000) break
    // Claim it first so two runs never answer the same email.
    const { data: claimed } = await db.from('mail_messages').update({ agent_seen: true }).eq('id', m.id).eq('agent_seen', false).select('id')
    if (!claimed?.length) continue
    const from = (m.from_addr ?? '').toLowerCase()
    if (isMachineMail(from, m.subject) || ignored(rules, from) || from === box.address.toLowerCase()) {
      res.skipped++
      continue
    }
    let t: Triage | null = null
    try {
      t = await triage(config, agent, m, await threadText(db, m), business)
    } catch (e) {
      res.error = e instanceof Error ? e.message.slice(0, 200) : 'AI error'
      // Let it be tried again next run.
      await db.from('mail_messages').update({ agent_seen: false }).eq('id', m.id)
      break
    }
    if (!t) { res.skipped++; continue }
    await db.from('mail_messages').update({ ai_category: t.category, ai_priority: t.priority, ai_summary: t.summary || null }).eq('id', m.id)
    if (!t.needsReply || !t.reply) { res.skipped++; continue }

    const subject = /^re:/i.test(m.subject ?? '') ? (m.subject ?? '') : `Re: ${m.subject ?? ''}`.trim()
    const block = autoSendBlock({ agent, rules, planAuto: limits.auto, t, from, text: `${m.subject ?? ''}\n${m.body_text ?? ''}`, known: !!m.contact_id, sentToday, now: new Date() })
    const base = {
      account_id: m.account_id,
      mail_account_id: m.mail_account_id,
      agent_id: agent.id,
      reply_to_id: m.id,
      to_addrs: [from],
      cc_addrs: [] as string[],
      subject: subject.slice(0, 500),
      body_text: t.reply,
      confidence: t.confidence,
    }
    if (block) {
      await db.from('mail_drafts').insert({ ...base, status: 'pending', reason: block.slice(0, 500) })
      res.drafted++
      continue
    }
    try {
      const refs = [m.thread_key, m.message_id].filter((x, i, a): x is string => !!x && a.indexOf(x) === i)
      const row = agent.from_name ? { ...box, display_name: agent.from_name } : box
      const sent = await sendMail(db, row, { to: [from], cc: [], subject, text: t.reply, inReplyTo: m.message_id, references: refs }, m.contact_id)
      await db.from('mail_drafts').insert({ ...base, status: 'sent', auto_sent: true, reason: 'Sent on its own: every rule passed.', sent_message_id: sent.id, decided_at: new Date().toISOString() })
      sentToday++
      res.sent++
    } catch (e) {
      await db.from('mail_drafts').insert({ ...base, status: 'pending', reason: `Could not send on its own: ${e instanceof Error ? e.message.slice(0, 200) : 'error'}` })
      res.drafted++
    }
  }
  return res
}

/** Load one mailbox row for the agent runner. */
export async function mailboxRow(db: SupabaseClient, id: string, accountId: string): Promise<MailAccountRow | null> {
  const { data } = await db.from('mail_accounts').select(MAIL_ACCOUNT_COLS).eq('id', id).eq('account_id', accountId).maybeSingle()
  return (data as MailAccountRow | null) ?? null
}
