import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { parseSesEvent, verifySns, isAwsCertUrl, type SnsMessage } from '@/lib/email/sns'
import { suppress } from '@/lib/email/campaigns'

export const runtime = 'nodejs'

/**
 * POST /api/public/email/ses-events — Amazon SNS endpoint for SES bounce
 * and complaint notifications. Every message's signature is verified.
 * Hard bounces and spam complaints mark the recipient and add the address
 * to the account's suppression list, so it is never emailed again.
 */
export async function POST(request: Request) {
  const raw = await request.text()
  let m: SnsMessage
  try {
    m = JSON.parse(raw)
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 })
  }
  if (!(await verifySns(m))) return NextResponse.json({ error: 'bad signature' }, { status: 403 })

  if (m.Type === 'SubscriptionConfirmation') {
    if (m.SubscribeURL) {
      const u = new URL(m.SubscribeURL)
      if (u.protocol === 'https:' && /^sns\.[a-z0-9-]+\.amazonaws\.com(\.cn)?$/.test(u.hostname)) await fetch(m.SubscribeURL)
    }
    return NextResponse.json({ ok: true, confirmed: true })
  }
  if (m.Type !== 'Notification') return NextResponse.json({ ok: true })

  const ev = parseSesEvent(m.Message)
  if ((ev.kind !== 'bounce' && ev.kind !== 'complaint') || !ev.messageId) return NextResponse.json({ ok: true })
  if (ev.kind === 'bounce' && !ev.permanent) return NextResponse.json({ ok: true, transient: true })

  const db = supabaseAdmin()
  const { data: rows } = await db
    .from('email_campaign_recipients')
    .select('id, account_id, campaign_id, email')
    .eq('message_id', ev.messageId)
  for (const r of rows ?? []) {
    if (ev.recipients.length && !ev.recipients.includes(String(r.email).toLowerCase())) continue
    await db
      .from('email_campaign_recipients')
      .update({ status: ev.kind === 'bounce' ? 'bounced' : 'complained', error: ev.kind })
      .eq('id', r.id)
    await suppress(db, r.account_id as string, r.email as string, ev.kind, r.campaign_id as string)
    if (ev.kind === 'bounce') {
      // A hard bounce proves the address is dead — mark the contact too.
      await db
        .from('contacts')
        .update({ email_status: 'invalid', email_check_reason: 'hard_bounce', email_verified_at: new Date().toISOString() })
        .eq('account_id', r.account_id)
        .ilike('email', String(r.email).replace(/[%_\\]/g, '\\$&'))
    }
    await db.rpc('refresh_email_campaign_counts', { p_campaign: r.campaign_id })
  }
  return NextResponse.json({ ok: true })
}

// Not used by SNS; keeps a GET from erroring loudly in logs.
export async function GET() {
  return NextResponse.json({ ok: true, hint: 'SNS endpoint', cert_check: isAwsCertUrl('https://sns.us-east-1.amazonaws.com/x.pem') })
}
