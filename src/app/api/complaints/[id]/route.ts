import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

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
  const patch: Record<string, unknown> = { updated_at: now }
  if (['open', 'in_progress', 'resolved'].includes(b?.status)) {
    patch.status = b.status
    patch.resolved_at = b.status === 'resolved' ? now : null
  }
  if (typeof b?.resolution === 'string') patch.resolution = b.resolution.trim().slice(0, 4000) || null
  const { data, error } = await supabaseAdmin().from('complaints').update(patch).eq('id', id).eq('account_id', ctx.accountId).select('id').maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Complaint not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
