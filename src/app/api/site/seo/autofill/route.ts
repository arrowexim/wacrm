import { NextResponse } from 'next/server'
import { requireRole, toErrorResponse } from '@/lib/auth/account'
import { checkRateLimit, rateLimitResponse, RATE_LIMITS } from '@/lib/rate-limit'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { logAiUsage } from '@/lib/ai/usage'
import { supabaseAdmin } from '@/lib/ai/admin-client'
import { AiError } from '@/lib/ai/types'
import { loadStore } from '@/lib/site/data'
import { loadPayments, loadStoreSettings } from '@/lib/store/orders'
import { buyerInfo } from '@/lib/site/buyer-info'
import { autofillSystemPrompt, autofillUserMessage, countryCode, parseDraft, splitAddress, type SeoFacts } from '@/lib/site/seo-autofill'

export const maxDuration = 120

/** Text the owner wrote anywhere on the store's pages (headings, banners, story, badges, FAQs). */
function storeWords(site: unknown): string[] {
  const out = new Set<string>()
  const walk = (v: unknown, depth: number) => {
    if (depth > 8 || out.size > 80) return
    if (typeof v === 'string') {
      const t = v.replace(/\*\*|__|\[|\]\([^)]*\)/g, '').replace(/\s+/g, ' ').trim()
      if (t.length >= 12 && t.length <= 400 && !/^https?:|^#|^\/|^[\w-]+$/.test(t)) out.add(t)
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, depth + 1))
    else if (v && typeof v === 'object') for (const [k, x] of Object.entries(v)) if (!/^(adv_|custom_css|image|id$|link|url|font|scheme)/.test(k)) walk(x, depth + 1)
  }
  walk(site, 0)
  return [...out]
}

/**
 * POST /api/site/seo/autofill (admin): a draft of every SEO & GEO field,
 * written by the account's AI from the store's own facts. Nothing is saved:
 * the page fills the empty fields and the owner checks them and presses Save.
 */
export async function POST() {
  try {
    const { accountId, userId, account } = await requireRole('admin')
    const lim = checkRateLimit(`seo-fill:${userId}`, RATE_LIMITS.aiDraft)
    if (!lim.success) return rateLimitResponse(lim)
    const db = supabaseAdmin()
    const config = await loadAiConfig(db, accountId, { requireActive: false }).catch(() => null)
    if (!config) return NextResponse.json({ error: 'Add your AI key in Settings → AI to fill this with AI.', code: 'ai_not_configured' }, { status: 400 })

    const { data: link } = await db.from('catalogue_links').select('title, whatsapp, site, store_content').eq('account_id', accountId).maybeSingle()
    const data = await loadStore(db, { account_id: accountId, title: link?.title ?? null, whatsapp: link?.whatsapp ?? null, site: link?.site, store_content: link?.store_content }, { drafts: true })
    const [{ data: inv }, settings, payments, { data: domains }] = await Promise.all([
      db.from('invoice_settings').select('seller_name, seller_address, seller_country, seller_phone, seller_email').eq('account_id', accountId).maybeSingle(),
      loadStoreSettings(db, accountId).catch(() => null),
      loadPayments(db, accountId).catch(() => null),
      db.from('store_domains').select('domain, is_primary, verified_at').eq('account_id', accountId),
    ])
    const buyer = settings ? buyerInfo(settings.shipping, payments?.enabled ? payments.methods : []) : null
    const prices = data.products.flatMap((p) => p.options.map((o) => o.price)).filter((n) => n > 0)
    const domain = (domains ?? []).find((d) => d.is_primary && d.verified_at)?.domain ?? (domains ?? []).find((d) => d.verified_at)?.domain ?? ''
    const zones = settings?.shipping.zones ?? []
    const facts: SeoFacts = {
      store: data.content.prefs.title || link?.title || account?.name || '',
      storeText: [...storeWords(data.doc), ...data.content.seo.faqs.map((f) => `${f.q} ${f.a}`)],
      products: data.products.map((p) => ({ name: p.name, category: p.category })),
      collections: data.collections.map((c) => c.name),
      priceFrom: prices.length ? Math.min(...prices) : null,
      priceTo: prices.length ? Math.max(...prices) : null,
      shipping: (buyer?.rates ?? []).map((r) => `${r.name}: ${r.free ? 'free' : `$${r.from}${r.perKg ? ` first kg, +$${r.perKg}/kg` : ''}`}${r.days ? `, ${r.days}` : ''}`),
      shipsTo: zones.some((z) => z.countries.includes('*')) ? ['Worldwide'] : zones.flatMap((z) => z.countries),
      processing: buyer?.processing ?? '',
      pay: buyer?.pay ?? [],
      currencies: data.content.markets?.currencies?.map((c) => (typeof c === 'string' ? c : (c as { code?: string }).code ?? '')).filter(Boolean) ?? [],
      seller: { name: inv?.seller_name ?? '', address: inv?.seller_address ?? '', country: inv?.seller_country ?? '', phone: inv?.seller_phone ?? '', email: inv?.seller_email ?? data.doc.store.email ?? '' },
      domain,
    }

    try {
      const r = await generateReply({ config, systemPrompt: autofillSystemPrompt(), messages: [{ role: 'user', content: autofillUserMessage(facts) }], maxTokens: 2500 })
      void logAiUsage(db, { accountId, conversationId: null, mode: 'draft', provider: config.provider, model: config.model, usage: r.usage })
      const draft = parseDraft(r.text)
      if (!draft) return NextResponse.json({ error: 'The AI answer could not be read. Please try again.' }, { status: 502 })
      const addr = splitAddress(facts.seller.address || data.doc.store.address || '')
      const shareImage = firstImage(data.doc) ?? data.products.find((p) => p.image)?.image ?? ''
      return NextResponse.json({
        draft,
        business: {
          legal_name: facts.seller.name,
          phone: facts.seller.phone,
          email: facts.seller.email,
          street: addr.street,
          city: addr.city,
          region: addr.region,
          postcode: addr.postcode,
          country: countryCode(facts.seller.country),
          hours: '',
        },
        share_image: /^https:\/\//.test(shareImage) ? shareImage : '',
      })
    } catch (err) {
      if (err instanceof AiError) return NextResponse.json({ error: err.message, code: err.code }, { status: err.status })
      throw err
    }
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** The first big picture on the home page (hero or slideshow), for link previews. */
function firstImage(doc: { templates?: { home?: { settings?: Record<string, unknown>; blocks?: { settings?: Record<string, unknown> }[] }[] } }): string | null {
  for (const s of doc.templates?.home ?? []) {
    for (const v of [s.settings?.image, ...(s.blocks ?? []).map((b) => b.settings?.image)]) if (typeof v === 'string' && /^https:\/\//.test(v)) return v
  }
  return null
}
