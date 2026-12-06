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
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
  if (typeof b?.done === 'boolean') patch.done_at = b.done ? new Date().toISOString() : null
  if (typeof b?.title === 'string' && b.title.trim()) patch.title = b.title.trim().slice(0, 300)
  if ('due_at' in (b ?? {})) {
    patch.due_at = typeof b.due_at === 'string' && !Number.isNaN(Date.parse(b.due_at)) ? new Date(b.due_at).toISOString() : null
  }
  const { data, error } = await supabaseAdmin()
    .from('tasks')
    .update(patch)
    .eq('id', id)
    .eq('account_id', ctx.accountId)
    .select('id')
    .maybeSingle()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  if (!data) return NextResponse.json({ error: 'Task not found' }, { status: 404 })
  return NextResponse.json({ ok: true })
}
