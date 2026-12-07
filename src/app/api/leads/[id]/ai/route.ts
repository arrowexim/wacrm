import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runLeadAi } from '@/lib/leads/lead-ops'

// AI read of one lead: score, reasons, next step and a ready reply.
export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  try {
    const read = await runLeadAi(supabaseAdmin(), ctx.accountId, id, ctx.userId)
    return NextResponse.json({ ai: read })
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'AI failed' }, { status: 502 })
  }
}
