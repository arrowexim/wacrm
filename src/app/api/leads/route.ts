import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { latestConversationIds } from '@/lib/leads/conversation-ids'
import { logActivity } from '@/lib/leads/workflow'
import { countryFromPhone, isLeadScore, isLeadSource, scoreLeadText } from '@/lib/leads'

const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)

export async function GET() {
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase
      .from('leads')
      .select('*, contact:contacts(id, name, phone)')
      .order('created_at', { ascending: false })
      .limit(1000)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    const conv = await latestConversationIds(supabase, (data ?? []).map((l) => l.contact_id as string))
    return NextResponse.json({
      leads: (data ?? []).map((l) => ({ ...l, conversation_id: l.contact_id ? conv.get(l.contact_id) ?? null : null })),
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
  const name = str(b?.name, 200)
  const phone = str(b?.phone, 40)?.replace(/[^\d+]/g, '') || null
  const email = str(b?.email, 200)
  if (!name && !phone && !email) return NextResponse.json({ error: 'Add a name, phone or email.' }, { status: 400 })
  const interest = str(b?.interest, 2000)
  const value = b?.value === '' || b?.value == null ? null : Number(b.value)
  const { data, error } = await supabaseAdmin()
    .from('leads')
    .insert({
      account_id: ctx.accountId,
      created_by: ctx.userId,
      name,
      phone,
      email,
      company: str(b?.company, 200),
      country: str(b?.country, 80) ?? countryFromPhone(phone),
      source: isLeadSource(b?.source) ? b.source : 'other',
      score: isLeadScore(b?.score) ? b.score : scoreLeadText(interest),
      interest,
      value: value !== null && Number.isFinite(value) && value >= 0 ? value : null,
      notes: str(b?.notes, 4000),
    })
    .select('id')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  await logActivity(supabaseAdmin(), { accountId: ctx.accountId, leadId: data.id, kind: 'created', body: 'Lead added by hand', userId: ctx.userId })
  return NextResponse.json({ id: data.id }, { status: 201 })
}
