import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { runChannel, type ChannelRow } from '@/lib/channels/sync'

// "Sync now": products | orders | stock | all.
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const { id } = await params
  const b = await request.json().catch(() => null)
  const what = ['products', 'orders', 'stock', 'all'].includes(b?.what) ? b.what : 'all'
  const db = supabaseAdmin()
  const { data: ch } = await db.from('sales_channels').select('*').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!ch) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const result = await runChannel(db, ch as ChannelRow, what)
  return NextResponse.json(result, { status: result.ok ? 200 : 502 })
}
