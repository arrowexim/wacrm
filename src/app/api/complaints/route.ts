import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { COMPLAINT_CATEGORIES } from '@/lib/complaints'

// Order problems from report to solved.
export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase.from('complaints').select('*').order('created_at', { ascending: false }).limit(1000)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ complaints: data ?? [] })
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
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  const issue = str(b?.issue, 4000)
  if (!issue) return NextResponse.json({ error: 'Describe what went wrong.' }, { status: 400 })
  const category = (COMPLAINT_CATEGORIES as readonly string[]).includes(String(b?.category)) ? String(b?.category) : 'other'
  const db = supabaseAdmin()
  const contactId = typeof b?.contact_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.contact_id) ? b.contact_id : null
  if (contactId) {
    const { data } = await db.from('contacts').select('id').eq('id', contactId).eq('account_id', ctx.accountId).maybeSingle()
    if (!data) return NextResponse.json({ error: 'Buyer not found.' }, { status: 404 })
  }
  const { data, error } = await db
    .from('complaints')
    .insert({ account_id: ctx.accountId, contact_id: contactId, buyer_name: str(b?.buyer_name, 200), order_ref: str(b?.order_ref, 120), category, issue, created_by: ctx.userId })
    .select('id')
    .single()
  if (error || !data) return NextResponse.json({ error: error?.message ?? 'Could not save.' }, { status: 500 })
  // A task so it isn't forgotten.
  await db.from('tasks').insert({
    account_id: ctx.accountId,
    title: `Complaint: ${str(b?.buyer_name, 80) ?? 'buyer'}${b?.order_ref ? ` · ${str(b.order_ref, 60)}` : ''}`.slice(0, 300),
    notes: issue.slice(0, 2000),
    due_at: new Date(Date.now() + 86_400_000).toISOString(),
    priority: 'high',
    contact_id: contactId,
    source: 'complaint',
    created_by: ctx.userId,
  })
  return NextResponse.json(data, { status: 201 })
}
