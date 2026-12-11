import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isShareToken } from '@/lib/share'
import { parseSubmission, saveCaptureLead, type CaptureSettings } from '@/lib/leads/capture'

// Public: the website's Contact form and Email signup sections post here.
// Each submission becomes (or updates) a lead and alerts the owner. The
// store link must be turned on. Light per-address rate limit.
const hits = new Map<string, number[]>()
function limited(key: string): boolean {
  const now = Date.now()
  const recent = (hits.get(key) ?? []).filter((t) => now - t < 10 * 60_000)
  recent.push(now)
  hits.set(key, recent)
  if (hits.size > 5000) hits.clear()
  return recent.length > 6
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params
  if (!isShareToken(token)) return NextResponse.json({ error: 'This store is closed.' }, { status: 404 })
  const db = supabaseAdmin()
  const { data: link } = await db.from('catalogue_links').select('account_id, enabled').eq('token', token).maybeSingle()
  if (!link?.enabled) return NextResponse.json({ error: 'This store is closed.' }, { status: 404 })
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(`${token}:${ip}`)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })

  const body = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const news = body?.kind === 'newsletter'
  const email = typeof body?.email === 'string' ? body.email.trim() : ''
  if (news && !email) return NextResponse.json({ error: 'Please enter your email.' }, { status: 400 })
  const parsed = parseSubmission(news ? { ...body, name: email.split('@')[0] || 'Subscriber', phone: '', message: 'Signed up for emails on the website' } : body)
  if (!parsed.ok) return parsed.bot ? NextResponse.json({ ok: true }) : NextResponse.json({ error: parsed.error }, { status: 400 })

  // Use the account's lead-capture reply settings when they have them.
  const { data: cap } = await db.from('lead_capture').select('reply_enabled, reply_template, reply_language, quote_currency').eq('account_id', link.account_id).maybeSingle()
  const settings: CaptureSettings = {
    account_id: link.account_id as string,
    reply_enabled: !news && !!cap?.reply_enabled,
    reply_template: (cap?.reply_template as string | null) ?? null,
    reply_language: (cap?.reply_language as string | null) ?? null,
    quote_currency: (cap?.quote_currency as string | null) ?? 'USD',
  }
  try {
    await saveCaptureLead(db, settings, parsed.value, 'form', undefined, { summary: news ? 'Email signup' : 'Website contact form' })
    return NextResponse.json({ ok: true })
  } catch (err) {
    console.error('[store form] save failed', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
