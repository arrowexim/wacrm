import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

const DEFAULTS = {
  followup_enabled: false,
  followup_first_hours: 20,
  followup_second_hours: 72,
  followup_template: null as string | null,
  followup_template_lang: 'en',
}

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data } = await supabase.from('sales_settings').select('*').eq('account_id', accountId).maybeSingle()
    const { data: templates } = await supabase
      .from('message_templates')
      .select('name, language, status')
      .eq('status', 'APPROVED')
      .order('name')
      .limit(200)
    return NextResponse.json({ settings: { ...DEFAULTS, ...(data ?? {}) }, templates: templates ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function PUT(request: Request) {
  let ctx
  try {
    ctx = await requireRole('admin')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = await request.json().catch(() => null)
  const first = Math.round(Number(b?.followup_first_hours ?? DEFAULTS.followup_first_hours))
  const second = Math.round(Number(b?.followup_second_hours ?? DEFAULTS.followup_second_hours))
  if (!(first >= 1 && first <= 23) || !(second >= 24 && second <= 336)) {
    return NextResponse.json({ error: 'First reminder: 1-23 hours. Second: 24-336 hours.' }, { status: 400 })
  }
  const template = typeof b?.followup_template === 'string' && b.followup_template.trim() ? b.followup_template.trim().slice(0, 512) : null
  const lang = typeof b?.followup_template_lang === 'string' && /^[a-z]{2}(_[A-Z]{2})?$/.test(b.followup_template_lang) ? b.followup_template_lang : 'en'
  const { error } = await supabaseAdmin()
    .from('sales_settings')
    .upsert({
      account_id: ctx.accountId,
      followup_enabled: Boolean(b?.followup_enabled),
      followup_first_hours: first,
      followup_second_hours: second,
      followup_template: template,
      followup_template_lang: lang,
      updated_at: new Date().toISOString(),
    })
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ ok: true })
}
