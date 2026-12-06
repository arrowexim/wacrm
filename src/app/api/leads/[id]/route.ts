import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isLeadScore, isLeadStatus } from '@/lib/leads'

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const now = new Date().toISOString()
  const patch: Record<string, unknown> = { updated_at: now, last_activity_at: now }
  if (isLeadStatus(b?.status)) patch.status = b.status
  if (isLeadScore(b?.score)) patch.score = b.score
  if (typeof b?.notes === 'string') patch.notes = b.notes.slice(0, 4000) || null
  if ('value' in (b ?? {})) {
    const v = b.value === '' || b.value == null ? null : Number(b.value)
    if (v !== null && !(Number.isFinite(v) && v >= 0)) return NextResponse.json({ error: 'Invalid value.' }, { status: 400 })
    patch.value = v
  }
  const { data, error } = await supabaseAdmin()
    .from('leads')
    .update(patch)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
