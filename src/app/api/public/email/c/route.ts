import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { checkLinkSig, readToken, siteOrigin } from '@/lib/email/tokens'

export const runtime = 'nodejs'

/** Click redirect: records the first click, then sends the reader on. Only signed destinations. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const id = readToken('c', q.get('t'))
  const dest = q.get('u') ?? ''
  if (!id || !/^https?:\/\//i.test(dest) || !checkLinkSig(id, dest, q.get('s'))) {
    return NextResponse.redirect(siteOrigin(), 302)
  }
  const db = supabaseAdmin()
  const now = new Date().toISOString()
  const { data } = await db
    .from('email_campaign_recipients')
    .update({ clicked_at: now })
    .eq('id', id)
    .is('clicked_at', null)
    .select('campaign_id, opened_at')
  if (data?.length) {
    // A click proves an open even when images were blocked.
    if (!data[0].opened_at) await db.from('email_campaign_recipients').update({ opened_at: now }).eq('id', id)
    await db.rpc('refresh_email_campaign_counts', { p_campaign: data[0].campaign_id })
  }
  return NextResponse.redirect(dest, 302)
}
