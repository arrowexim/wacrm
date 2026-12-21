import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { deprecateFlow } from '@/lib/whatsapp/forms'
import { waForForms as wa } from '@/lib/whatsapp/forms-server'

// One form: its responses (GET, ?csv=1 for a spreadsheet) or delete it (DELETE).

type Ctx = { params: Promise<{ id: string }> }

export async function GET(request: Request, { params }: Ctx) {
  try {
    const { accountId } = await getCurrentAccount()
    const { id } = await params
    const db = supabaseAdmin()
    const { data: form } = await db.from('whatsapp_forms').select('id, name, fields').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!form) return NextResponse.json({ error: 'Form not found.' }, { status: 404 })
    const { data } = await db.from('form_responses').select('id, answers, created_at, contact_id, conversation_id, contacts(name, phone)').eq('form_id', id).eq('account_id', accountId).order('created_at', { ascending: false }).limit(2000)
    const rows = (data ?? []) as unknown as { id: string; answers: Record<string, string>; created_at: string; contact_id: string | null; conversation_id: string | null; contacts: { name: string | null; phone: string | null } | null }[]
    if (new URL(request.url).searchParams.get('csv') === '1') {
      const fields = (form.fields as { key: string; label: string }[]) ?? []
      const esc = (v: unknown) => `"${String(v ?? '').replace(/"/g, '""')}"`
      const head = ['Date', 'Name', 'Phone', ...fields.map((f) => f.label)].map(esc).join(',')
      const body = rows.map((r) => [r.created_at, r.contacts?.name, r.contacts?.phone, ...fields.map((f) => r.answers?.[f.key])].map(esc).join(','))
      return new NextResponse([head, ...body].join('\n'), { headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': `attachment; filename="form-responses.csv"` } })
    }
    return NextResponse.json({ form, responses: rows })
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function DELETE(_request: Request, { params }: Ctx) {
  try {
    const { accountId } = await requireRole('admin')
    const { id } = await params
    const db = supabaseAdmin()
    const { data: form } = await db.from('whatsapp_forms').select('meta_flow_id').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!form) return NextResponse.json({ error: 'Form not found.' }, { status: 404 })
    const c = await wa(accountId)
    if (c && form.meta_flow_id) await deprecateFlow(c.token, form.meta_flow_id as string)
    await db.from('whatsapp_forms').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (e) {
    return toErrorResponse(e)
  }
}
