import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanSettings } from '@/lib/invoices'

// The seller details printed on every invoice, and the number prefixes.

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data } = await supabase.from('invoice_settings').select('*').eq('account_id', accountId).maybeSingle()
    return NextResponse.json({ settings: data ?? null })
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
  const cleaned = cleanSettings(await request.json().catch(() => null))
  if (typeof cleaned === 'string') return NextResponse.json({ error: cleaned }, { status: 400 })
  const { data, error } = await supabaseAdmin()
    .from('invoice_settings')
    .upsert({ account_id: ctx.accountId, ...cleaned, updated_at: new Date().toISOString() }, { onConflict: 'account_id' })
    .select('*')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })
  return NextResponse.json({ settings: data })
}
