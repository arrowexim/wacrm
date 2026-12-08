import { randomUUID } from 'node:crypto'
import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse } from '@/lib/rate-limit'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { loadSender, runCampaignBatch, startCampaign } from '@/lib/email/campaigns'
import { renderEmail } from '@/lib/email/render'
import { sesSend } from '@/lib/email/ses'

export const runtime = 'nodejs'
export const maxDuration = 120

type Ctx = { params: Promise<{ id: string }> }

/**
 * POST /api/email/campaigns/:id/action (admin+)
 * Body: { action: 'test', to } | { action: 'start' } | { action: 'pause' }
 *     | { action: 'cancel' } | { action: 'send' }   (one ~60 s sending batch)
 */
export async function POST(request: Request, { params }: Ctx) {
  try {
    const { id } = await params
    const { supabase, accountId, userId } = await requireRole('admin')
    const limit = checkRateLimit(`email-action:${userId}`, { limit: 60, windowMs: 60_000 })
    if (!limit.success) return rateLimitResponse(limit)

    const b = ((await request.json().catch(() => null)) ?? {}) as { action?: string; to?: string }
    const { data: c } = await supabase
      .from('email_campaigns')
      .select('id, status, subject, preheader, html, track_opens, track_clicks')
      .eq('id', id)
      .eq('account_id', accountId)
      .maybeSingle()
    if (!c) return NextResponse.json({ error: 'Campaign not found.' }, { status: 404 })
    const db = supabaseAdmin()

    switch (b.action) {
      case 'test': {
        const to = (b.to ?? '').trim().toLowerCase()
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) return NextResponse.json({ error: 'Enter an email address for the test.' }, { status: 400 })
        if (!c.subject.trim() || !c.html.trim()) return NextResponse.json({ error: 'Add a subject and content first.' }, { status: 400 })
        const cfg = await loadSender(db, accountId)
        if (!cfg) return NextResponse.json({ error: 'Set up email sending in Settings → Email sending first.' }, { status: 400 })
        // A throwaway id: test links render but don't touch any real recipient.
        const msg = renderEmail({
          subject: `[TEST] ${c.subject}`,
          preheader: c.preheader ?? '',
          html: c.html,
          fromName: cfg.fromName,
          footerAddress: cfg.footerAddress,
          recipientId: randomUUID(),
          fields: { name: 'Test Buyer', company: 'Test Company', email: to },
          trackOpens: false,
          trackClicks: false,
        })
        try {
          await sesSend(cfg, { to, subject: msg.subject, html: msg.html, text: msg.text, unsubscribeUrl: msg.unsubscribeUrl })
        } catch (err) {
          return NextResponse.json({ error: `SES: ${(err as Error).message}` }, { status: 400 })
        }
        return NextResponse.json({ ok: true })
      }
      case 'start': {
        if (!(await loadSender(db, accountId))) {
          return NextResponse.json({ error: 'Set up email sending in Settings → Email sending first.' }, { status: 400 })
        }
        try {
          const r = await startCampaign(db, accountId, id)
          return NextResponse.json({ ok: true, ...r })
        } catch (err) {
          return NextResponse.json({ error: (err as Error).message }, { status: 400 })
        }
      }
      case 'pause': {
        await db.from('email_campaigns').update({ status: 'paused' }).eq('id', id).eq('status', 'sending')
        return NextResponse.json({ ok: true })
      }
      case 'cancel': {
        if (c.status === 'sent') return NextResponse.json({ error: 'Already sent.' }, { status: 400 })
        await db.from('email_campaign_recipients').update({ status: 'skipped', error: 'cancelled' }).eq('campaign_id', id).in('status', ['queued', 'sending'])
        await db.from('email_campaigns').update({ status: 'cancelled', finished_at: new Date().toISOString() }).eq('id', id)
        await db.rpc('refresh_email_campaign_counts', { p_campaign: id })
        return NextResponse.json({ ok: true })
      }
      case 'send': {
        const r = await runCampaignBatch(db, id, 60_000)
        return NextResponse.json(r)
      }
      default:
        return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}
