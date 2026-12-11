import { NextResponse } from 'next/server'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadStore } from '@/lib/site/data'

export const dynamic = 'force-dynamic'

// What the storefront shows for this account, for the editor's live
// preview (the editor lays its unsaved settings over it). Includes
// hidden pages and draft blog posts so they can be previewed.
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    let { data: link, error } = await db.from('catalogue_links').select('title, whatsapp, store_content').eq('account_id', accountId).maybeSingle()
    if (error) ({ data: link } = await db.from('catalogue_links').select('title, whatsapp').eq('account_id', accountId).maybeSingle())
    const data = await loadStore(db, { account_id: accountId, title: link?.title ?? null, whatsapp: link?.whatsapp ?? null, store_content: (link as { store_content?: unknown } | null)?.store_content }, { drafts: true })
    return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}
