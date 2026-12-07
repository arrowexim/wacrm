import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { connectSocialPage, socialVerifyToken, socialWebhookUrl } from '@/lib/leads/social'

const COLS = 'id, page_id, page_name, instagram_username, messages_on, lead_ads_on, status, last_error, created_at'

export async function GET() {
  try {
    const { supabase, accountId, role } = await getCurrentAccount()
    const { data } = await supabase.from('social_pages').select(COLS).eq('account_id', accountId).order('created_at')
    const admin = role === 'admin' || role === 'owner'
    return NextResponse.json({
      pages: data ?? [],
      webhook: admin ? { url: socialWebhookUrl(), verifyToken: socialVerifyToken(), appReady: Boolean(process.env.META_APP_SECRET) } : null,
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** { token } — the Page access token the owner pastes. */
export async function POST(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const body = (await request.json().catch(() => null)) as { token?: unknown } | null
    if (typeof body?.token !== 'string' || !body.token.trim()) return NextResponse.json({ error: 'Paste your Page access token' }, { status: 400 })
    try {
      const r = await connectSocialPage(supabaseAdmin(), accountId, body.token)
      return NextResponse.json({ ok: true, ...r })
    } catch (err) {
      return NextResponse.json({ error: err instanceof Error ? err.message : 'Could not connect' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** { id, messages_on?, lead_ads_on? } */
export async function PATCH(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as { id?: unknown; messages_on?: unknown; lead_ads_on?: unknown } | null
    if (typeof b?.id !== 'string') return NextResponse.json({ error: 'id required' }, { status: 400 })
    const patch: Record<string, boolean> = {}
    if (typeof b.messages_on === 'boolean') patch.messages_on = b.messages_on
    if (typeof b.lead_ads_on === 'boolean') patch.lead_ads_on = b.lead_ads_on
    await supabaseAdmin().from('social_pages').update(patch).eq('id', b.id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const id = new URL(request.url).searchParams.get('id') ?? ''
    await supabaseAdmin().from('social_pages').delete().eq('id', id).eq('account_id', accountId)
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
