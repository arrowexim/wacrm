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
    const first = await db.from('catalogue_links').select('title, whatsapp, site, store_content').eq('account_id', accountId).maybeSingle()
    const link: { title: string | null; whatsapp: string | null; site?: unknown; store_content?: unknown } | null = first.error
      ? (await db.from('catalogue_links').select('title, whatsapp').eq('account_id', accountId).maybeSingle()).data
      : first.data
    const data = await loadStore(db, { account_id: accountId, title: link?.title ?? null, whatsapp: link?.whatsapp ?? null, site: link?.site, store_content: link?.store_content }, { drafts: true })
    return NextResponse.json({ data }, { headers: { 'Cache-Control': 'no-store' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}
