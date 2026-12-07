import { NextResponse, after } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { verifyMetaWebhookSignature, verifyTokenMatches } from '@/lib/whatsapp/webhook-signature'
import { handleSocialWebhook, socialVerifyToken } from '@/lib/leads/social'

export const maxDuration = 60

/** Meta's one-time check when the webhook is added to the app. */
export async function GET(request: Request) {
  const q = new URL(request.url).searchParams
  const expected = socialVerifyToken()
  const presented = q.get('hub.verify_token') ?? ''
  if (q.get('hub.mode') === 'subscribe' && expected && verifyTokenMatches(expected, presented)) {
    return new NextResponse(q.get('hub.challenge') ?? '', { status: 200, headers: { 'content-type': 'text/plain' } })
  }
  return new NextResponse('Forbidden', { status: 403 })
}

/** Instagram + Messenger DMs and Lead Ads (objects `instagram` and `page`). */
export async function POST(request: Request) {
  const raw = await request.text()
  if (raw.length > 1_000_000) return new NextResponse('Too large', { status: 413 })
  if (!verifyMetaWebhookSignature(raw, request.headers.get('x-hub-signature-256'))) {
    return new NextResponse('Bad signature', { status: 401 })
  }
  let body: unknown
  try {
    body = JSON.parse(raw)
  } catch {
    return new NextResponse('Bad JSON', { status: 400 })
  }
  after(async () => {
    try {
      await handleSocialWebhook(supabaseAdmin(), body as Parameters<typeof handleSocialWebhook>[1])
    } catch (err) {
      console.error('[meta webhook] failed', err)
    }
  })
  return NextResponse.json({ ok: true })
}
