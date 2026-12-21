import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { createOfferPaymentLink, offerTotal, type OfferLine } from '@/lib/sales/payment-link'
import { logActivity } from '@/lib/leads/workflow'
import { usesHairCatalog } from '@/lib/account/hair-catalog'

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  try {
    const { supabase } = await getCurrentAccount()
    const { data, error } = await supabase
      .from('lead_offers')
      .select('id, items, shipping, discount, currency, total, note, status, payment_provider, payment_url, paid_at, created_at')
      .eq('lead_id', id)
      .order('created_at', { ascending: false })
      .limit(20)
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ offers: data ?? [] })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const num = (v: unknown) => (Number.isFinite(Number(v)) ? Math.round(Number(v) * 100) / 100 : NaN)

/** Make a quote with a payment link for this lead. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params
  let ctx
  try {
    ctx = await requireRole('agent')
  } catch (err) {
    return toErrorResponse(err)
  }
  const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
  const lines: OfferLine[] = []
  for (const raw of Array.isArray(b?.lines) ? b.lines.slice(0, 50) : []) {
    const o = (raw ?? {}) as Record<string, unknown>
    const name = typeof o.name === 'string' ? o.name.trim().slice(0, 200) : ''
    const qty = Math.floor(Number(o.qty))
    const price = num(o.price)
    if (name && qty > 0 && price >= 0) lines.push({ name, qty, price })
  }
  if (!lines.length) return NextResponse.json({ error: 'Add at least one item with a name, quantity and price.' }, { status: 400 })
  const shipping = Math.max(0, num(b?.shipping) || 0)
  const discount = Math.max(0, num(b?.discount) || 0)
  const currency = typeof b?.currency === 'string' && /^[A-Z]{3}$/.test(b.currency) ? b.currency : 'USD'
  const note = typeof b?.note === 'string' ? b.note.trim().slice(0, 1000) : ''
  const total = offerTotal({ lines, shipping, discount })
  if (!(total > 0)) return NextResponse.json({ error: 'The total must be more than 0.' }, { status: 400 })

  const db = supabaseAdmin()
  const { data: lead } = await db.from('leads').select('id, name, company, contact_id, status').eq('id', id).eq('account_id', ctx.accountId).maybeSingle()
  if (!lead) return NextResponse.json({ error: 'Lead not found' }, { status: 404 })
  const { data: acc } = await db.from('accounts').select('name').eq('id', ctx.accountId).maybeSingle()
  const business = (acc?.name as string | undefined) || 'Our business'
  // Offer payment links are PayPal invoices on the platform's own PayPal
  // account (ARROW EXIM's), so only its workspace makes them; other
  // businesses send the quote and collect payment their own way.
  const ownPaypal = await usesHairCatalog(db, ctx.accountId)
  const link = b?.payment_link === false || !ownPaypal ? { result: null } : await createOfferPaymentLink({
    lines, shipping, discount, currency, business,
    note: note || `Quote for ${lead.name || lead.company || 'you'} from ${business}.`,
  })

  const { data: offer, error } = await db
    .from('lead_offers')
    .insert({
      account_id: ctx.accountId,
      lead_id: id,
      contact_id: lead.contact_id,
      items: lines,
      shipping,
      discount,
      currency,
      total,
      note: note || null,
      status: 'sent',
      payment_provider: link.result?.provider ?? null,
      payment_ref: link.result?.reference ?? null,
      payment_url: link.result?.url ?? null,
      created_by: ctx.userId,
    })
    .select('id, payment_url, total, currency')
    .single()
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  await db.from('leads').update({ value: total, currency, ...(['new', 'contacted', 'qualified'].includes(lead.status as string) ? { status: 'quoted' } : {}) }).eq('id', id)
  await logActivity(db, {
    accountId: ctx.accountId,
    leadId: id,
    userId: ctx.userId,
    kind: 'other',
    body: `Quote ${currency} ${total.toFixed(2)}${link.result ? ' with a payment link' : ''}`,
    meta: { offer_id: offer.id },
  })
  return NextResponse.json({ offer, linkError: (link as { error?: string }).error ?? null })
}
