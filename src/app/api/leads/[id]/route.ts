import { NextResponse } from 'next/server'
import { rewardReferrer } from '@/lib/leads/capture'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isLeadScore, isLeadStatus } from '@/lib/leads'
import { leadMessages } from '@/lib/leads/lead-ops'
import { latestConversationIds } from '@/lib/leads/conversation-ids'
import { CLOSED_STATUSES, logActivity } from '@/lib/leads/workflow'

const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) || null : undefined)

// One lead with everything around it: timeline, WhatsApp messages, tasks.
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data: lead, error } = await supabase.from('leads').select('*, contact:contacts(id, name, phone)').eq('id', id).maybeSingle()
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
    const db = supabaseAdmin()
    const [{ data: activities }, { data: tasks }, messages, conv] = await Promise.all([
      supabase.from('lead_activities').select('id, kind, body, meta, created_at, created_by').eq('lead_id', id).order('created_at', { ascending: false }).limit(100),
      db.from('tasks').select('id, title, notes, due_at, done_at, priority, source').eq('account_id', accountId).eq('lead_id', id).order('created_at', { ascending: false }).limit(30),
      leadMessages(db, lead.contact_id as string | null, 40),
      latestConversationIds(supabase, lead.contact_id ? [lead.contact_id as string] : []),
    ])
    return NextResponse.json({
      lead: { ...lead, conversation_id: lead.contact_id ? (conv.get(lead.contact_id as string) ?? null) : null },
      activities: activities ?? [],
      tasks: tasks ?? [],
      messages,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const db = supabaseAdmin()
  const { data: before } = await db.from('leads').select('status, score').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!before) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })

  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updated_at: now, last_activity_at: now }
  if (isLeadStatus(b?.status)) patch.status = b.status
  if (isLeadScore(b?.score)) patch.score = b.score
  if (typeof b?.notes === 'string') patch.notes = b.notes.slice(0, 4000) || null
  for (const [k, max] of [['name', 200], ['company', 200], ['country', 80], ['email', 200], ['interest', 2000]] as const) {
    const v = str(b?.[k], max)
    if (v !== undefined) patch[k] = v
  }
  if (typeof b?.phone === 'string') patch.phone = b.phone.replace(/[^\d+]/g, '').slice(0, 20) || null
  if ('value' in (b ?? {})) {
    const v = b.value === '' || b.value == null ? null : Number(b.value)
    if (v !== null && !(Number.isFinite(v) && v >= 0)) return NextResponse.json({ error: 'Invalid value.' }, { status: 400 })
    patch.value = v
  }
  // Follow-up schedule: a date, or null to stop reminders.
  if ('next_followup_at' in (b ?? {})) {
    const d = b.next_followup_at ? new Date(b.next_followup_at) : null
    if (d && Number.isNaN(d.getTime())) return NextResponse.json({ error: 'Invalid date.' }, { status: 400 })
    patch.next_followup_at = d ? d.toISOString() : null
  }
  // Won / lost ends the reminders.
  if (typeof patch.status === 'string' && CLOSED_STATUSES.has(patch.status)) patch.next_followup_at = null

  const { error } = await db.from('leads').update(patch).eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  if (patch.status && patch.status !== before.status) {
    await logActivity(db, { accountId: ctx.accountId, leadId: id, kind: 'status', body: `${before.status} → ${patch.status}`, userId: ctx.userId })
    if (CLOSED_STATUSES.has(patch.status as string)) {
      await db.from('tasks').update({ done_at: now, updated_at: now }).eq('lead_id', id).eq('source', 'followup_agent').is('done_at', null)
    }
    if (patch.status === 'won') await rewardReferrer(db, ctx.accountId, id)
  }
  if ('next_followup_at' in patch && !('status' in patch)) {
    await logActivity(db, {
      accountId: ctx.accountId,
      leadId: id,
      kind: 'followup',
      body: patch.next_followup_at ? `Follow-up set for ${String(patch.next_followup_at).slice(0, 10)}` : 'Follow-ups stopped',
      meta: { schedule: true },
      userId: ctx.userId,
    })
  }
  return NextResponse.json({ ok: true })
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { error } = await supabaseAdmin().from('leads').delete().eq('id', id).eq('account_id', ctx.accountId)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
