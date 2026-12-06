import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Private staff chat: one room per account.
export async function GET(request: Request) {
  try {
    const { supabase } = await getCurrentAccount()
    const after = new URL(request.url).searchParams.get('after')
    let q = supabase.from('team_messages').select('id, user_id, author_name, body, created_at').order('created_at', { ascending: false }).limit(200)
    if (after && !Number.isNaN(Date.parse(after))) q = q.gt('created_at', after)
    const { data, error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ messages: (data ?? []).reverse() })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('viewer')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const body = typeof b?.body === 'string' ? b.body.trim().slice(0, 4000) : ''
  if (!body) return NextResponse.json({ error: 'Write a message.' }, { status: 400 })
  const db = supabaseAdmin()
  const { data: prof } = await db.from('profiles').select('full_name, email').eq('user_id', ctx.userId).maybeSingle()
  const { data, error } = await db
    .from('team_messages')
    .insert({ account_id: ctx.accountId, user_id: ctx.userId, author_name: (prof?.full_name as string) || (prof?.email as string) || 'Team', body })
    .select('id, user_id, author_name, body, created_at')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ message: data }, { status: 201 })
}
