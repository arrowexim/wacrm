import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { backfillLeadsFromChats } from '@/lib/leads/from-chats'

// Turn existing WhatsApp chats into leads (once per contact).
export async function POST() {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  try {
    const r = await backfillLeadsFromChats(supabaseAdmin(), ctx.accountId)
    return NextResponse.json(r)
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not add chats as leads.' }, { status: 500 })
  }
}
