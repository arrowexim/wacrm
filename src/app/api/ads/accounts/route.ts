import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { encrypt } from '@/lib/whatsapp/encryption'
import { checkRateLimit, RATE_LIMITS } from '@/lib/rate-limit'
import { listAdAccounts, listPages } from '@/lib/ads/meta-ads'

/** Connected ad accounts (never the token). */
export async function GET() {
  try {
    const { accountId } = await requireRole('admin')
    const { data, error } = await supabaseAdmin()
      .from('ad_accounts')
      .select('network, external_id, name, currency, page_id, instagram_id, status, last_error, updated_at')
      .eq('account_id', accountId)
    if (error) throw error
    return NextResponse.json({ accounts: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/**
 * POST { network: 'meta', token, act?, page_id? }
 * Without act/page_id: checks the token and returns the ad accounts and
 * Pages it can use. With them: saves the connection (token encrypted).
 */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`ads-connect:${userId}`, RATE_LIMITS.adminAction)
    if (!limit.success) return NextResponse.json({ error: 'Too many tries, wait a minute' }, { status: 429 })
    const b = (await request.json().catch(() => null)) as { network?: string; token?: string; act?: string; page_id?: string } | null
    if (b?.network !== 'meta') return NextResponse.json({ error: 'Only Meta can be connected here for now' }, { status: 400 })
    const token = (b.token ?? '').trim()
    if (token.length < 30) return NextResponse.json({ error: 'Paste the access token' }, { status: 400 })
    let ads, pages
    try {
      ;[ads, pages] = await Promise.all([listAdAccounts(token), listPages(token)])
    } catch (e) {
      return NextResponse.json({ error: `Meta did not accept this token: ${e instanceof Error ? e.message : ''}` }, { status: 400 })
    }
    if (!b.act || !b.page_id) return NextResponse.json({ adAccounts: ads, pages })
    const act = ads.find((a) => a.id === b.act)
    const page = pages.find((p) => p.id === b.page_id)
    if (!act || !page) return NextResponse.json({ error: 'Pick an ad account and a Page from the list' }, { status: 400 })
    const { error } = await supabaseAdmin()
      .from('ad_accounts')
      .upsert(
        {
          account_id: accountId,
          network: 'meta',
          external_id: act.id,
          name: act.name,
          currency: act.currency,
          page_id: page.id,
          instagram_id: page.instagram_id,
          token_encrypted: encrypt(token),
          status: 'connected',
          last_error: null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'account_id,network' },
      )
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function DELETE(request: Request) {
  try {
    const { accountId } = await requireRole('admin')
    const network = new URL(request.url).searchParams.get('network')
    if (!network) return NextResponse.json({ error: 'network required' }, { status: 400 })
    const { error } = await supabaseAdmin().from('ad_accounts').delete().eq('account_id', accountId).eq('network', network)
    if (error) throw error
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
