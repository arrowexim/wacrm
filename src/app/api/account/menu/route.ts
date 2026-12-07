import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanMenuPrefs } from '@/lib/navigation/modules'

/** Settings → Menu: which sections this business shows. Admins only. */
export async function PUT(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const menu_prefs = cleanMenuPrefs(await request.json().catch(() => null))
    const { error } = await supabaseAdmin().from('accounts').update({ menu_prefs }).eq('id', ctx.accountId)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true, menu_prefs })
  } catch (err) {
    return toErrorResponse(err)
  }
}
