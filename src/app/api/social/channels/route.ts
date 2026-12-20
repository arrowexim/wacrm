// One status list for the simple "Connect your accounts" screen.
//
//   GET → { channels: [{ id, connected, name, available, error }], platformAdmin }
//
// available: the customer can connect with one click (the server has the
// network's shared app, or this business saved its own). When it is false the
// screen shows "Coming soon" to customers and the setup steps only to the
// platform owner. Never returns secrets or tokens.
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { isPlatformAdmin } from '@/lib/billing/billing'
import { sharedApp, type AppNetwork } from '@/lib/social/platform-apps'

type Row = Record<string, unknown> | null

const TABLES: Record<AppNetwork, { table: string; id: string; secret: string; name: string[] }> = {
  threads: { table: 'social_threads', id: 'app_id', secret: 'app_secret_encrypted', name: ['username'] },
  linkedin: { table: 'social_linkedin', id: 'client_id', secret: 'client_secret_encrypted', name: ['org_name', 'member_name'] },
  pinterest: { table: 'social_pinterest', id: 'app_id', secret: 'app_secret_encrypted', name: ['username'] },
  google: { table: 'social_google', id: 'client_id', secret: 'client_secret_encrypted', name: ['location_title', 'email'] },
  tiktok: { table: 'social_tiktok', id: 'client_key', secret: 'client_secret_encrypted', name: ['display_name'] },
  youtube: { table: 'social_youtube', id: 'client_id', secret: 'client_secret_encrypted', name: ['channel_title', 'email'] },
}

export async function GET() {
  try {
    const { supabase, accountId } = await requireRole('admin')
    const { data: u } = await supabase.auth.getUser()
    const metaReady = Boolean(
      (process.env.META_ES_APP_ID?.trim() || process.env.META_APP_ID?.trim()) &&
        (process.env.META_ES_APP_SECRET?.trim() || process.env.META_APP_SECRET?.trim()) &&
        process.env.META_FB_CONFIG_ID?.trim(),
    )
    const nets = Object.keys(TABLES) as AppNetwork[]
    const [pages, ...rows] = await Promise.all([
      supabase.from('social_pages').select('page_name, instagram_username, status').eq('account_id', accountId).order('created_at'),
      ...nets.map((n) => {
        const t = TABLES[n]
        return supabase.from(t.table).select(`${t.id}, ${t.secret}, status, last_error, ${t.name.join(', ')}`).eq('account_id', accountId).maybeSingle()
      }),
    ])
    const pageRows = (pages.data ?? []) as { page_name: string | null; instagram_username: string | null; status: string }[]
    const ig = pageRows.find((p) => p.instagram_username)
    const channels = [
      { id: 'facebook', connected: pageRows.length > 0, name: pageRows.map((p) => p.page_name).filter(Boolean).join(', ') || null, available: metaReady, error: pageRows.some((p) => p.status !== 'ok') ? 'Needs reconnecting' : null },
      { id: 'instagram', connected: !!ig, name: ig ? `@${ig.instagram_username}` : null, available: metaReady, error: null },
      ...nets.map((n, i) => {
        const t = TABLES[n]
        const d = (rows[i]?.data ?? null) as Row
        const own = Boolean(d?.[t.id] && d?.[t.secret])
        const name = t.name.map((k) => d?.[k]).find((v) => typeof v === 'string' && v) as string | undefined
        return {
          id: n,
          connected: d?.status === 'connected',
          name: name ? (n === 'threads' || n === 'pinterest' ? `@${name}` : name) : null,
          available: own || !!sharedApp(n),
          error: d?.status === 'error' ? ((d.last_error as string | null) ?? 'Needs reconnecting') : null,
        }
      }),
    ]
    return NextResponse.json({ channels, platformAdmin: isPlatformAdmin(u.user?.email) })
  } catch (err) {
    return toErrorResponse(err)
  }
}
