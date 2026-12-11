import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadStore } from '@/lib/site/data'

// What the storefront shows for this account, for the editor's live
// preview (the editor lays its unsaved settings over it).
export async function GET() {
  try {
    const { accountId, supabase } = await getCurrentAccount()
    const { data: link } = await supabase.from('catalogue_links').select('title, note, whatsapp').maybeSingle()
    const data = await loadStore(supabaseAdmin(), {
      account_id: accountId,
      title: link?.title ?? null,
      note: link?.note ?? null,
      whatsapp: link?.whatsapp ?? null,
    })
    return NextResponse.json({ data })
  } catch (err) {
    return toErrorResponse(err)
  }
}
