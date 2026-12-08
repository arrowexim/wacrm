import { supabaseAdmin } from '@/lib/automations/admin-client'
import { readToken } from '@/lib/email/tokens'

export const runtime = 'nodejs'

// 1×1 transparent GIF
const GIF = Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7', 'base64')

/** Open pixel: records the first open, always returns the image. */
export async function GET(request: Request) {
  const id = readToken('o', new URL(request.url).searchParams.get('t'))
  if (id) {
    const db = supabaseAdmin()
    const { data } = await db
      .from('email_campaign_recipients')
      .update({ opened_at: new Date().toISOString() })
      .eq('id', id)
      .is('opened_at', null)
      .select('campaign_id')
    if (data?.length) await db.rpc('refresh_email_campaign_counts', { p_campaign: data[0].campaign_id })
  }
  return new Response(GIF, {
    headers: { 'content-type': 'image/gif', 'cache-control': 'no-store, max-age=0', 'content-length': String(GIF.length) },
  })
}
