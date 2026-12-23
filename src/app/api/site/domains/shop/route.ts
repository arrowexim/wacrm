// Buy a domain through OrchidBird (Name.com reseller, paid to the platform by PayPal).
//   GET                                   this business's domain orders + whether sales are on
//   POST { action:'search', keyword }      available names with OrchidBird's prices
//   POST { action:'quote', domain }        the total for 1, 2, 3 and 5 years
//   POST { action:'buy', domain, years, contact, shown }  start a PayPal payment (admin)
import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { isPlatformAdmin, platformCreds } from '@/lib/billing/billing'
import { completeDomainOrder } from '@/lib/domains/complete'
import { createPaypalOrder } from '@/lib/store/paypal'
import { publicOrigin } from '@/lib/store/orders'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { cleanContact, customerError, lookupDomain, NamecomError, priceForYears, retailPrice, retailTotal, searchDomains } from '@/lib/domains/namecom'
import { loadRegistrar } from '@/lib/domains/registrar'

const DOMAIN = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/
const TLDS = ['com', 'in', 'co.in', 'store', 'shop', 'net', 'co', 'online', 'org', 'io', 'ai', 'biz']
const YEARS = [1, 2, 3, 5]
const money = (n: number) => Math.round(n * 100) / 100

export async function GET() {
  try {
    const { supabase, accountId } = await getCurrentAccount()
    const { data: me } = await supabase.auth.getUser()
    const owner = isPlatformAdmin(me.user?.email)
    // The owner can use the shop while it is still off for customers (to test it).
    const cfg = await loadRegistrar(supabaseAdmin(), { evenIfOff: owner })
    const { data, error } = await supabase
      .from('domain_orders')
      .select('id, domain, years, price_usd, renewal_usd, status, expires_at, autorenew, error, mode, created_at')
      .eq('account_id', accountId)
      .order('created_at', { ascending: false })
      .limit(50)
    return NextResponse.json({
      owner,
      enabled: !!cfg && (!!platformCreds() || owner),
      test: cfg?.mode === 'test',
      orders: error ? [] : (data ?? []).map((o) => (owner ? o : { ...o, error: customerError(o.error) })),
      missing: !!error && /domain_orders/.test(error.message),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

export async function POST(request: Request) {
  try {
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    if (!b) return NextResponse.json({ error: 'Bad request.' }, { status: 400 })
    const db = supabaseAdmin()
    const who = await getCurrentAccount()
    const { data: meNow } = await who.supabase.auth.getUser()
    const isOwner = isPlatformAdmin(meNow.user?.email)
    const cfg = await loadRegistrar(db, { evenIfOff: isOwner })
    if (!cfg) return NextResponse.json({ error: 'Buying domains is not switched on yet.' }, { status: 409 })

    if (b.action === 'search') {
      const ctx = await getCurrentAccount()
      const limit = checkRateLimit(`domain-search:${ctx.userId}`, { limit: 30, windowMs: 60_000 })
      if (!limit.success) return rateLimitResponse(limit)
      const raw = String(b.keyword ?? '').toLowerCase().trim().replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, '')
      const keyword = raw.replace(/[^a-z0-9.-]/g, '').slice(0, 63)
      if (keyword.length < 2) return NextResponse.json({ error: 'Type a name to search.' }, { status: 400 })
      try {
        const hits = await searchDomains(cfg, keyword, keyword.includes('.') ? undefined : TLDS)
        const results = hits
          .filter((h) => DOMAIN.test(h.domainName.toLowerCase()))
          .map((h) => ({
            domain: h.domainName.toLowerCase(),
            available: h.purchasable && typeof h.purchasePrice === 'number',
            premium: !!h.premium,
            price: h.purchasable && typeof h.purchasePrice === 'number' ? retailPrice(h.purchasePrice, cfg.markupPct, cfg.minMargin) : null,
            renewal: h.purchasable && typeof h.renewalPrice === 'number' ? retailPrice(h.renewalPrice, cfg.markupPct, cfg.minMargin) : null,
          }))
          .sort((x, y) => Number(y.available) - Number(x.available) || TLDS.indexOf(x.domain.split('.').slice(1).join('.')) - TLDS.indexOf(y.domain.split('.').slice(1).join('.')))
          .slice(0, 30)
        return NextResponse.json({ results, test: cfg.mode === 'test' })
      } catch (e) {
        return NextResponse.json({ error: isOwner && e instanceof NamecomError ? e.message : 'Search is not working right now. Try again in a few minutes.' }, { status: 502 })
      }
    }

    if (b.action === 'quote') {
      const limit = checkRateLimit(`domain-quote:${who.userId}`, { limit: 30, windowMs: 60_000 })
      if (!limit.success) return rateLimitResponse(limit)
      const domain = String(b.domain ?? '').toLowerCase().trim()
      if (!DOMAIN.test(domain)) return NextResponse.json({ error: 'Pick a domain from the search.' }, { status: 400 })
      const quotes = (await Promise.all(YEARS.map(async (years) => {
        const cost = await priceForYears(cfg, domain, years).catch(() => null)
        return cost === null ? null : { years, price: retailTotal(cost, years, cfg.markupPct, cfg.minMargin), ...(isOwner ? { cost: money(cost) } : {}) }
      }))).filter((x) => x !== null)
      if (!quotes.length) return NextResponse.json({ error: 'Could not get the price. Try again in a minute.' }, { status: 502 })
      return NextResponse.json({ quotes })
    }

    if (b.action === 'buy') {
      const ctx = await requireRole('admin')
      const limit = checkRateLimit(`domain-buy:${ctx.userId}`, RATE_LIMITS.adminAction)
      if (!limit.success) return rateLimitResponse(limit)
      const { data: me } = await ctx.supabase.auth.getUser()
      const owner = isPlatformAdmin(me.user?.email)
      const pp = platformCreds()
      if (!pp && !owner) return NextResponse.json({ error: 'Payments for domains are not set up yet.' }, { status: 409 })
      const domain = String(b.domain ?? '').toLowerCase().trim()
      if (!DOMAIN.test(domain)) return NextResponse.json({ error: 'Pick a domain from the search.' }, { status: 400 })
      const years = YEARS.includes(Number(b.years)) ? Number(b.years) : 1
      const c = cleanContact(b.contact)
      if (!c.ok) return NextResponse.json({ error: c.error }, { status: 400 })
      // Price is read again now; never trust a price from the browser.
      const hit = await lookupDomain(cfg, domain).catch(() => null)
      if (!hit?.purchasable || typeof hit.purchasePrice !== 'number') return NextResponse.json({ error: 'That domain is no longer available.' }, { status: 409 })
      const total = await priceForYears(cfg, domain, years).catch(() => null)
      if (total === null) return NextResponse.json({ error: 'Could not get the price. Try again in a minute.' }, { status: 502 })
      const cost = money(total)
      const price = retailTotal(total, years, cfg.markupPct, cfg.minMargin)
      const now = owner ? cost : price
      if (!(Number(b.shown) + 0.001 >= now)) return NextResponse.json({ error: `The price is now $${now.toFixed(2)}. Close this and search again to see it.` }, { status: 409 })
      const renewal = typeof hit.renewalPrice === 'number' ? retailPrice(hit.renewalPrice, cfg.markupPct, cfg.minMargin) : null
      const { data: order, error } = await db
        .from('domain_orders')
        .insert({ account_id: ctx.accountId, domain, years, mode: cfg.mode, premium: !!hit.premium, cost_usd: cost, price_usd: price, renewal_usd: renewal, contact: c.contact })
        .select('id')
        .single()
      if (error || !order) return NextResponse.json({ error: error?.message.includes('domain_orders') ? 'Run migration 110 first.' : 'Could not start the order.' }, { status: 500 })
      // The OrchidBird owner buys at cost: no PayPal, charged to the Name.com account.
      if (owner) {
        await db.from('domain_orders').update({ status: 'paid', price_usd: cost, updated_at: new Date().toISOString() }).eq('id', order.id)
        const { data: full } = await db.from('domain_orders').select('*').eq('id', order.id).single()
        const done = await completeDomainOrder(db, cfg, full, { connectStore: b.use !== 'app' })
        if (!done.ok) return NextResponse.json({ error: `Name.com did not register it: ${done.error}` }, { status: 502 })
        return NextResponse.json({ registered: true, domain, cost, test: cfg.mode === 'test' })
      }
      if (!pp) return NextResponse.json({ error: 'Payments for domains are not set up yet.' }, { status: 409 })
      const origin = publicOrigin(request)
      try {
        const pay = await createPaypalOrder(
          pp,
          {
            intent: 'CAPTURE',
            purchase_units: [{
              reference_id: order.id,
              custom_id: order.id,
              description: `Domain ${domain}, ${years} year${years > 1 ? 's' : ''}`.slice(0, 127),
              amount: { currency_code: 'USD', value: price.toFixed(2) },
            }],
            payment_source: {
              paypal: {
                experience_context: {
                  brand_name: 'OrchidBird',
                  shipping_preference: 'NO_SHIPPING',
                  user_action: 'PAY_NOW',
                  return_url: `${origin}/api/site/domains/shop/return`,
                  cancel_url: `${origin}/store/domains?cancelled=1`,
                },
              },
            },
          },
          `dom-${order.id}`,
        )
        await db.from('domain_orders').update({ paypal_order_id: pay.id, updated_at: new Date().toISOString() }).eq('id', order.id)
        return NextResponse.json({ approveUrl: pay.approveUrl, price, test: cfg.mode === 'test' })
      } catch (e) {
        await db.from('domain_orders').update({ status: 'cancelled', error: 'Payment could not start', updated_at: new Date().toISOString() }).eq('id', order.id)
        return NextResponse.json({ error: e instanceof Error ? e.message : 'Payment could not start.' }, { status: 502 })
      }
    }

    return NextResponse.json({ error: 'Unknown action.' }, { status: 400 })
  } catch (err) {
    return toErrorResponse(err)
  }
}
