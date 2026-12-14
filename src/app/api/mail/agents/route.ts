// Mail agents.
//   GET                       agents, plan limits, today's work, whether AI is set up
//   POST   { mail_account_id, name, role, tone, mode, from_name, rules }   (admin)
//   PATCH  { id, ...same fields, enabled }                                  (admin)
//   DELETE ?id=                                                             (admin)
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { isPlatformAdmin } from '@/lib/billing/billing'
import { loadAiConfig } from '@/lib/ai/config'
import { agentLimits, cleanRules, DEFAULT_RULES, TONES } from '@/lib/mail/agent'

const UUID = /^[0-9a-f-]{36}$/i
const COLS = 'id, mail_account_id, name, role, tone, mode, from_name, rules, enabled, created_at'

async function limitsFor(accountId: string, email: string | null | undefined) {
  const { data } = await supabaseAdmin().from('account_billing').select('plan, status').eq('account_id', accountId).maybeSingle()
  return agentLimits((data?.plan as string | null) ?? null, (data?.status as string | null) ?? null, isPlatformAdmin(email))
}

function fields(b: Record<string, unknown>, allowAuto: boolean): Record<string, unknown> | string {
  const out: Record<string, unknown> = {}
  if (b.name !== undefined) {
    const n = String(b.name).trim().slice(0, 60)
    if (!n) return 'Give the agent a name.'
    out.name = n
  }
  if (b.role !== undefined) out.role = String(b.role).slice(0, 4000)
  if (b.tone !== undefined) out.tone = (TONES as readonly string[]).includes(String(b.tone)) ? b.tone : 'friendly'
  if (b.mode !== undefined) {
    if (b.mode === 'auto' && !allowAuto) return 'Your plan keeps replies for review. Upgrade to Growth or Pro to let agents send on their own.'
    out.mode = b.mode === 'auto' ? 'auto' : 'review'
  }
  if (b.from_name !== undefined) out.from_name = String(b.from_name).trim().slice(0, 120) || null
  if (b.rules !== undefined) out.rules = cleanRules(b.rules)
  if (typeof b.enabled === 'boolean') out.enabled = b.enabled
  return out
}

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data: me } = await supabase.auth.getUser()
    const db = supabaseAdmin()
    const [{ data: agents, error }, limits, ai] = await Promise.all([
      supabase.from('mail_agents').select(COLS).eq('account_id', accountId).order('created_at'),
      limitsFor(accountId, me.user?.email),
      loadAiConfig(db, accountId).catch(() => null),
    ])
    if (error) return NextResponse.json({ agents: [], missing: /mail_agents/.test(error.message) })
    const since = new Date(Date.now() - 86_400_000).toISOString()
    const { data: drafts } = await db.from('mail_drafts').select('agent_id, status, auto_sent').eq('account_id', accountId).gte('created_at', since).limit(2000)
    const stats: Record<string, { sent: number; review: number }> = {}
    for (const d of drafts ?? []) {
      const k = String(d.agent_id ?? '')
      stats[k] ??= { sent: 0, review: 0 }
      if (d.auto_sent) stats[k].sent++
      else if (d.status === 'pending') stats[k].review++
    }
    return NextResponse.json({ agents: agents ?? [], limits, ai: !!ai, stats, defaults: DEFAULT_RULES })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const rl = checkRateLimit(`mail-agents:${ctx.userId}`, RATE_LIMITS.adminAction)
    if (!rl.success) return rateLimitResponse(rl)
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || typeof b.mail_account_id !== 'string' || !UUID.test(b.mail_account_id)) return NextResponse.json({ error: 'Pick the mailbox it works on.' }, { status: 400 })
    const { data: me } = await ctx.supabase.auth.getUser()
    const limits = await limitsFor(ctx.accountId, me.user?.email)
    const db = supabaseAdmin()
    const { count } = await db.from('mail_agents').select('id', { count: 'exact', head: true }).eq('account_id', ctx.accountId)
    if ((count ?? 0) >= limits.agents) return NextResponse.json({ error: `Your ${limits.plan} plan has ${limits.agents} mail agent${limits.agents === 1 ? '' : 's'}. Upgrade for more.` }, { status: 402 })
    const { data: box } = await db.from('mail_accounts').select('id').eq('id', b.mail_account_id).eq('account_id', ctx.accountId).maybeSingle()
    if (!box) return NextResponse.json({ error: 'Mailbox not found.' }, { status: 404 })
    const { data: busy } = await db.from('mail_agents').select('id').eq('mail_account_id', b.mail_account_id).eq('enabled', true).limit(1)
    if (busy?.length) return NextResponse.json({ error: 'This mailbox already has an agent. Pause it first, or pick another mailbox.' }, { status: 409 })
    const f = fields({ rules: DEFAULT_RULES, ...b, name: b.name ?? 'Mail agent' }, limits.auto)
    if (typeof f === 'string') return NextResponse.json({ error: f }, { status: 400 })
    const { data, error } = await db.from('mail_agents').insert({ ...f, account_id: ctx.accountId, mail_account_id: b.mail_account_id, created_by: ctx.userId }).select(COLS).single()
    if (error) return NextResponse.json({ error: /mail_agents/.test(error.message) ? 'Run migration 112 first.' : 'Could not save.' }, { status: 500 })
    return NextResponse.json({ agent: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b || typeof b.id !== 'string' || !UUID.test(b.id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const { data: me } = await ctx.supabase.auth.getUser()
    const limits = await limitsFor(ctx.accountId, me.user?.email)
    const f = fields(b, limits.auto)
    if (typeof f === 'string') return NextResponse.json({ error: f }, { status: 400 })
    const db = supabaseAdmin()
    if (f.enabled === true) {
      const { data: cur } = await db.from('mail_agents').select('mail_account_id').eq('id', b.id).eq('account_id', ctx.accountId).maybeSingle()
      const { data: busy } = cur ? await db.from('mail_agents').select('id').eq('mail_account_id', cur.mail_account_id).eq('enabled', true).neq('id', b.id).limit(1) : { data: [] }
      if (busy?.length) return NextResponse.json({ error: 'Another agent already works this mailbox. Pause it first.' }, { status: 409 })
    }
    const { data, error } = await db.from('mail_agents').update({ ...f, updated_at: new Date().toISOString() }).eq('id', b.id).eq('account_id', ctx.accountId).select(COLS).maybeSingle()
    if (error || !data) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
    return NextResponse.json({ agent: data })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    if (!UUID.test(id)) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    await supabaseAdmin().from('mail_agents').delete().eq('id', id).eq('account_id', ctx.accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
