import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { latestConversationIds } from '@/lib/leads/conversation-ids'

export async function GET(request: Request) {
  try {
    const { supabase } = await getCurrentAccount()
    const done = new URL(request.url).searchParams.get('done') === '1'
    let q = supabase
      .from('tasks')
      .select('*, contact:contacts(id, name, phone), lead:leads(id, name), quotation:quotations(id, total_usd, conversation_id)')
      .limit(500)
    q = done
      ? q.not('done_at', 'is', null).order('done_at', { ascending: false })
      : q.is('done_at', null).order('due_at', { ascending: true, nullsFirst: false })
    const { data, error } = await q
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const conv = await latestConversationIds(supabase, (data ?? []).map((t) => t.contact_id as string))
    return NextResponse.json({
      tasks: (data ?? []).map((t) => ({
        ...t,
        conversation_id: t.quotation?.conversation_id ?? (t.contact_id ? conv.get(t.contact_id) ?? null : null),
      })),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const title = typeof b?.title === 'string' ? b.title.trim().slice(0, 300) : ''
  if (!title) return NextResponse.json({ error: 'What needs doing?' }, { status: 400 })
  const due = typeof b?.due_at === 'string' && !Number.isNaN(Date.parse(b.due_at)) ? new Date(b.due_at).toISOString() : null
  const uuid = (v: unknown) => (typeof v === 'string' && /^[0-9a-f-]{36}$/i.test(v) ? v : null)
  const { data, error } = await supabaseAdmin()
    .from('tasks')
    .insert({
      account_id: ctx.accountId,
      created_by: ctx.userId,
      assigned_to: uuid(b?.assigned_to) ?? ctx.userId,
      title,
      notes: typeof b?.notes === 'string' ? b.notes.slice(0, 4000) : null,
      due_at: due,
      priority: ['low', 'normal', 'high'].includes(b?.priority) ? b.priority : 'normal',
      contact_id: uuid(b?.contact_id),
      lead_id: uuid(b?.lead_id),
      quotation_id: uuid(b?.quotation_id),
    })
    .select('id')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ id: data.id }, { status: 201 })
}
