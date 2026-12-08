import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { readToken } from '@/lib/email/tokens'
import { suppress } from '@/lib/email/campaigns'

export const runtime = 'nodejs'

const page = (title: string, body: string) =>
  new NextResponse(
    `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title}</title></head>
<body style="font:16px/1.6 Arial,sans-serif;background:#f6f6f6;margin:0;padding:48px 16px;color:#222">
<div style="max-width:460px;margin:0 auto;background:#fff;border-radius:12px;padding:32px;text-align:center;box-shadow:0 1px 3px rgba(0,0,0,.08)">${body}</div></body></html>`,
    { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' } },
  )

async function unsubscribe(token: string | null): Promise<string | null> {
  const id = readToken('u', token)
  if (!id) return null
  const db = supabaseAdmin()
  const { data: r } = await db
    .from('email_campaign_recipients')
    .select('id, account_id, campaign_id, email, unsubscribed_at')
    .eq('id', id)
    .maybeSingle()
  if (!r) return 'unknown'
  await suppress(db, r.account_id as string, r.email as string, 'unsubscribe', r.campaign_id as string)
  if (!r.unsubscribed_at) {
    await db.from('email_campaign_recipients').update({ unsubscribed_at: new Date().toISOString() }).eq('id', id)
    await db.rpc('refresh_email_campaign_counts', { p_campaign: r.campaign_id })
  }
  return r.email as string
}

/**
 * GET shows a confirm button (link scanners in mail servers open links,
 * so a GET must never unsubscribe on its own). POST — from that button or
 * from the inbox's one-click "Unsubscribe" (RFC 8058) — does it.
 */
export async function GET(request: Request) {
  const t = new URL(request.url).searchParams.get('t')
  if (!readToken('u', t)) return page('Link not valid', '<h2>This link is not valid</h2><p>It may have been copied incompletely.</p>')
  return page(
    'Unsubscribe',
    `<h2 style="margin-top:0">Unsubscribe?</h2><p>You will stop getting marketing emails from us.</p>
<form method="post"><input type="hidden" name="t" value="${t!.replace(/[^\w.-]/g, '')}">
<button type="submit" style="background:#111;color:#fff;border:0;border-radius:8px;padding:12px 24px;font-size:16px;cursor:pointer">Unsubscribe me</button></form>`,
  )
}

export async function POST(request: Request) {
  const url = new URL(request.url)
  let t = url.searchParams.get('t')
  if (!t) {
    const form = await request.formData().catch(() => null)
    const v = form?.get('t')
    t = typeof v === 'string' ? v : null
  }
  const email = await unsubscribe(t)
  if (!email) return page('Link not valid', '<h2>This link is not valid</h2>')
  return page('Unsubscribed', `<h2 style="margin-top:0">You're unsubscribed</h2><p>We won't send marketing emails${email !== 'unknown' ? ` to <b>${email.replace(/</g, '&lt;')}</b>` : ''} again.</p>`)
}
