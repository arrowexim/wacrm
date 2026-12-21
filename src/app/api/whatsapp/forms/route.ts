import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { waForForms as wa } from '@/lib/whatsapp/forms-server'
import { cleanFields, deprecateFlow, FORM_LIMITS, FormError, publishForm, type FormDef, type FormKind } from '@/lib/whatsapp/forms'

// WhatsApp Forms.
//   GET                                   forms, with response counts
//   POST { name, kind, title, intro, cta, fields }       save and publish
//   PUT  { id, ...same }                  save changes and publish a new version

const KINDS: FormKind[] = ['lead', 'booking', 'feedback', 'order', 'custom']
const text = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(/\u0000/g, '').trim().slice(0, max) : '')


export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const { data, error } = await db.from('whatsapp_forms').select('id, name, kind, title, intro, cta, fields, meta_flow_id, status, status_note, updated_at').eq('account_id', accountId).order('updated_at', { ascending: false })
    if (error) return NextResponse.json({ needs123: /whatsapp_forms/.test(error.message), forms: [] })
    const counts = new Map<string, number>()
    const { data: rs } = await db.from('form_responses').select('form_id').eq('account_id', accountId).limit(10000)
    for (const r of rs ?? []) if (r.form_id) counts.set(r.form_id as string, (counts.get(r.form_id as string) ?? 0) + 1)
    return NextResponse.json({ forms: (data ?? []).map((f) => ({ ...f, responses: counts.get(f.id as string) ?? 0 })) })
  } catch (e) {
    return toErrorResponse(e)
  }
}

function read(b: Record<string, unknown> | null): { form: Omit<FormDef, 'id'>; problems: string[] } {
  const { fields, problems } = cleanFields(b?.fields)
  const name = text(b?.name, 100)
  const title = text(b?.title, FORM_LIMITS.title) || name.slice(0, FORM_LIMITS.title)
  const cta = text(b?.cta, FORM_LIMITS.cta) || 'Fill in'
  if (!name) problems.unshift('Give the form a name.')
  const kind = KINDS.includes(b?.kind as FormKind) ? (b!.kind as FormKind) : 'custom'
  return { form: { name, kind, title, intro: text(b?.intro, FORM_LIMITS.intro) || null, cta, fields }, problems }
}

async function saveAndPublish(accountId: string, userId: string, id: string | null, b: Record<string, unknown> | null) {
  const { form, problems } = read(b)
  if (problems.length) return NextResponse.json({ error: problems.join(' ') }, { status: 400 })
  const db = supabaseAdmin()
  const row = { account_id: accountId, ...form, updated_at: new Date().toISOString() }
  let formId = id
  let oldFlow: string | null = null
  if (id) {
    const { data: cur } = await db.from('whatsapp_forms').select('meta_flow_id').eq('id', id).eq('account_id', accountId).maybeSingle()
    if (!cur) return NextResponse.json({ error: 'Form not found.' }, { status: 404 })
    oldFlow = (cur.meta_flow_id as string | null) ?? null
    const { error } = await db.from('whatsapp_forms').update(row).eq('id', id).eq('account_id', accountId)
    if (error) return NextResponse.json({ error: 'Could not save.' }, { status: 500 })
  } else {
    const { data, error } = await db.from('whatsapp_forms').insert({ ...row, created_by: userId }).select('id').single()
    if (error || !data) return NextResponse.json({ error: /whatsapp_forms/.test(error?.message ?? '') ? 'Run migration 123 first.' : 'Could not save.' }, { status: 500 })
    formId = data.id as string
  }
  const c = await wa(accountId)
  if (!c) {
    await db.from('whatsapp_forms').update({ status: 'draft', status_note: 'Connect WhatsApp to publish.' }).eq('id', formId!)
    return NextResponse.json({ ok: true, id: formId, published: false, note: 'Saved. Connect WhatsApp to publish it.' })
  }
  try {
    const flowId = await publishForm(c.token, c.wabaId, { id: formId!, ...form })
    await db.from('whatsapp_forms').update({ meta_flow_id: flowId, status: 'published', status_note: null }).eq('id', formId!)
    if (oldFlow && oldFlow !== flowId) await deprecateFlow(c.token, oldFlow)
    return NextResponse.json({ ok: true, id: formId, published: true })
  } catch (e) {
    const note = e instanceof Error ? e.message : 'Meta did not publish it.'
    await db.from('whatsapp_forms').update({ status: oldFlow ? 'published' : 'failed', status_note: note.slice(0, 2000) }).eq('id', formId!)
    return NextResponse.json({ error: note, id: formId }, { status: e instanceof FormError ? 400 : 502 })
  }
}

export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    return await saveAndPublish(accountId, userId, null, await request.json().catch(() => null))
  } catch (e) {
    return toErrorResponse(e)
  }
}

export async function PUT(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const b = await request.json().catch(() => null)
    const id = typeof b?.id === 'string' && /^[0-9a-f-]{36}$/i.test(b.id) ? b.id : null
    if (!id) return NextResponse.json({ error: 'Which form?' }, { status: 400 })
    return await saveAndPublish(accountId, userId, id, b)
  } catch (e) {
    return toErrorResponse(e)
  }
}
