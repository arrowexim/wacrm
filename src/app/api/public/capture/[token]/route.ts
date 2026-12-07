import { NextResponse } from 'next/server'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { captureByToken } from '@/lib/leads/capture-data'
import { parseSubmission, priceRequest, saveCaptureLead, type PriceVariant } from '@/lib/leads/capture'

// Public: the enquiry form and get-a-quote page post here. No sign-in;
// the long random token is the key. Light per-address rate limit.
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
  const db = supabaseAdmin()
  const cap = await captureByToken(db, token)
  if (!cap) return NextResponse.json({ error: 'This form is closed.' }, { status: 404 })
  const ip = (request.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown'
  if (limited(`${token}:${ip}`)) return NextResponse.json({ error: 'Too many tries. Please wait a few minutes.' }, { status: 429 })

  const body = await request.json().catch(() => null)
  const parsed = parseSubmission(body)
  if (!parsed.ok) return parsed.bot ? NextResponse.json({ ok: true }) : NextResponse.json({ error: parsed.error }, { status: 400 })
  const kind = (body as { kind?: string } | null)?.kind === 'quote' && cap.quote_enabled ? 'quote' : 'form'

  let priced: ReturnType<typeof priceRequest> | undefined
  if (kind === 'quote') {
    if (!parsed.value.items.length) return NextResponse.json({ error: 'Please add at least one product.' }, { status: 400 })
    const { data: variants } = await db
      .from('product_variants')
      .select('id, name, price, product:products!inner(name, price, price_currency, active, account_id)')
      .in('id', parsed.value.items.map((i) => i.variantId))
      .eq('product.account_id', cap.account_id)
    priced = priceRequest(parsed.value.items, (variants ?? []) as unknown as PriceVariant[])
    if (!priced.lines.length) return NextResponse.json({ error: 'Those products are no longer available.' }, { status: 400 })
  }
  // Came through a buyer's referral link?
  let referral: { leadId: string; name: string } | null = null
  const ref = (body as { ref?: unknown } | null)?.ref
  if (typeof ref === 'string' && /^[A-Za-z0-9]{6,16}$/.test(ref)) {
    const { data: code } = await db.from('referral_codes').select('lead_id').eq('code', ref).eq('account_id', cap.account_id).maybeSingle()
    if (code?.lead_id) {
      const { data: by } = await db.from('leads').select('id, name, company').eq('id', code.lead_id).maybeSingle()
      if (by) referral = { leadId: by.id as string, name: (by.name || by.company || 'a buyer') as string }
    }
  }
  // Opened from a WhatsApp chat (the order form link): tie it to that chat.
  const convId = (body as { conversationId?: unknown } | null)?.conversationId
  let chat: { conversationId: string; contactId: string } | null = null
  if (typeof convId === 'string' && /^[0-9a-f-]{36}$/i.test(convId)) {
    const { data: conv } = await db.from('conversations').select('id, contact_id').eq('id', convId).eq('account_id', cap.account_id).maybeSingle()
    if (conv?.contact_id) chat = { conversationId: conv.id as string, contactId: conv.contact_id as string }
  }
  try {
    const r = await saveCaptureLead(db, chat ? { ...cap, reply_enabled: false } : cap, parsed.value, kind, priced, { referral, chat })
    return NextResponse.json({ ok: true, replied: r.replied, total: priced?.total ?? null, currency: priced?.currency ?? null })
  } catch (err) {
    console.error('[capture] save failed', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
