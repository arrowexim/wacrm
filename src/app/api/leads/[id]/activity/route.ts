import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { afterContactPatch, logActivity, type ActivityKind } from '@/lib/leads/workflow'

// Log something on the lead's timeline. Contacting the buyer (WhatsApp,
// email, call, follow-up) also moves New → Contacted and plans the next
// reminder (2, 5, 10 days) and closes open follow-up tasks.
const CONTACT: ActivityKind[] = ['whatsapp', 'email', 'call', 'followup']
const ALLOWED: ActivityKind[] = ['note', ...CONTACT]

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const b = await request.json().catch(() => null)
  const kind = b?.kind as ActivityKind
  if (!ALLOWED.includes(kind)) return NextResponse.json({ error: 'Unknown activity' }, { status: 400 })
  const body = typeof b?.body === 'string' ? b.body.trim().slice(0, 4000) : ''
  if (kind === 'note' && !body) return NextResponse.json({ error: 'Write the note first.' }, { status: 400 })
  const db = supabaseAdmin()
  const { data: lead } = await db.from('leads').select('id, status, followup_step').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })

  await logActivity(db, { accountId: ctx.accountId, leadId: id, kind, body: body || null, userId: ctx.userId })
  const now = new Date()
  if (CONTACT.includes(kind)) {
    await db.from('leads').update(afterContactPatch(lead, now)).eq('id', id)
    await db
      .from('tasks')
      .update({ done_at: now.toISOString(), updated_at: now.toISOString() })
      .eq('lead_id', id)
      .eq('source', 'followup_agent')
      .is('done_at', null)
  } else {
    await db.from('leads').update({ last_activity_at: now.toISOString(), updated_at: now.toISOString() }).eq('id', id)
  }
  return NextResponse.json({ ok: true })
}
