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
  try {
    const r = await saveCaptureLead(db, cap, parsed.value, kind, priced)
    return NextResponse.json({ ok: true, replied: r.replied, total: priced?.total ?? null, currency: priced?.currency ?? null })
  } catch (err) {
    console.error('[capture] save failed', err)
    return NextResponse.json({ error: 'Something went wrong. Please try again.' }, { status: 500 })
  }
}
