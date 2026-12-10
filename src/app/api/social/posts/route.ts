import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { cleanMedia, cleanNetworks, postProblems, publishPost } from '@/lib/social/service'
import { cleanTiktokChoice } from '@/lib/social/tiktok'
import { cleanYoutubeChoice } from '@/lib/social/youtube'

export const maxDuration = 120

/** GET ?from=ISO&to=ISO → posts in that window (by schedule, else creation). */
export async function GET(request: Request) {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const q = new URL(request.url).searchParams
    const from = q.get('from')
    const to = q.get('to')
    let query = supabase
      .from('social_posts')
      .select('id, caption, media, networks, status, scheduled_at, published_at, results, source, product_id, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(300)
    if (from && !Number.isNaN(Date.parse(from))) query = query.or(`scheduled_at.gte.${from},and(scheduled_at.is.null,created_at.gte.${from})`)
    if (to && !Number.isNaN(Date.parse(to))) query = query.or(`scheduled_at.lte.${to},and(scheduled_at.is.null,created_at.lte.${to})`)
    const { data, error } = await query
    if (error) throw error
    const { data: pages } = await supabase.from('social_pages').select('id, page_name, instagram_username, status').eq('account_id', accountId)
    const { data: th } = await supabaseAdmin().from('social_threads').select('username, status').eq('account_id', accountId).maybeSingle()
    const threads = th?.status === 'connected' ? { username: (th.username as string | null) ?? null } : null
    const { data: li } = await supabaseAdmin().from('social_linkedin').select('member_name, org_name, post_as, status').eq('account_id', accountId).maybeSingle()
    const linkedin = li?.status === 'connected' ? { name: ((li.post_as === 'organization' && li.org_name) || li.member_name) as string | null } : null
    const { data: pi } = await supabaseAdmin().from('social_pinterest').select('username, board_name, status').eq('account_id', accountId).maybeSingle()
    const pinterest = pi?.status === 'connected' ? { username: (pi.username as string | null) ?? null, board: (pi.board_name as string | null) ?? null } : null
    const { data: gb } = await supabaseAdmin().from('social_google').select('location_title, status').eq('account_id', accountId).maybeSingle()
    const google = gb?.status === 'connected' ? { location: (gb.location_title as string | null) ?? null } : null
    const { data: tk } = await supabaseAdmin().from('social_tiktok').select('display_name, post_mode, status').eq('account_id', accountId).maybeSingle()
    const tiktok = tk?.status === 'connected' ? { name: (tk.display_name as string | null) ?? null, mode: (tk.post_mode as string) ?? 'inbox' } : null
    const { data: yt } = await supabaseAdmin().from('social_youtube').select('channel_title, status').eq('account_id', accountId).maybeSingle()
    const youtube = yt?.status === 'connected' ? { channel: (yt.channel_title as string | null) ?? null } : null
    return NextResponse.json({ posts: data ?? [], pages: pages ?? [], threads, linkedin, pinterest, google, tiktok, youtube })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** POST { caption, media, networks, when: 'now'|'schedule'|'draft', scheduled_at? } */
export async function POST(request: Request) {
  try {
    const { accountId, userId } = await requireRole('agent')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const caption = typeof b?.caption === 'string' ? b.caption.slice(0, 5000) : ''
    const media = cleanMedia(b?.media)
    const networks = cleanNetworks(b?.networks)
    const tiktok = networks.includes('tiktok') ? cleanTiktokChoice((b?.options as Record<string, unknown> | undefined)?.tiktok) : null
    const youtube = networks.includes('youtube') ? cleanYoutubeChoice((b?.options as Record<string, unknown> | undefined)?.youtube) : null
    const options = { ...(tiktok ? { tiktok } : {}), ...(youtube ? { youtube } : {}) }
    const when = b?.when === 'schedule' || b?.when === 'draft' ? b.when : 'now'
    if (when !== 'draft') {
      const problems = postProblems(caption, media, networks, options)
      if (problems.length) return NextResponse.json({ error: problems.join('. ') }, { status: 400 })
    }
    let scheduledAt: string | null = null
    if (when === 'schedule') {
      const t = Date.parse(String(b?.scheduled_at ?? ''))
      if (Number.isNaN(t) || t < Date.now() - 60_000) return NextResponse.json({ error: 'Pick a time in the future' }, { status: 400 })
      scheduledAt = new Date(t).toISOString()
    }
    const db = supabaseAdmin()
    const { data, error } = await db
      .from('social_posts')
      .insert({
        account_id: accountId,
        caption,
        media,
        networks: networks.length ? networks : ['facebook', 'instagram'],
        options,
        status: when === 'draft' ? 'draft' : 'scheduled',
        scheduled_at: when === 'now' ? new Date().toISOString() : scheduledAt,
        product_id: typeof b?.product_id === 'string' && /^[0-9a-f-]{36}$/i.test(b.product_id) ? b.product_id : null,
        created_by: userId,
      })
      .select('id')
      .single()
    if (error) throw error
    if (when === 'now') {
      const post = await publishPost(db, data.id as string)
      return NextResponse.json({ post })
    }
    return NextResponse.json({ post: { id: data.id, status: when === 'draft' ? 'draft' : 'scheduled' } })
  } catch (err) {
    return toErrorResponse(err)
  }
}
