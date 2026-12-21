import { NextResponse } from 'next/server'
import { getCurrentAccount, requireRole, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'
import { newShareToken } from '@/lib/share'

const COLS =
  'token, enabled, title, intro, thank_you, ask_company, ask_country, quote_enabled, quote_currency, reply_enabled, reply_template, reply_language, booking_enabled, booking_kinds, booking_minutes, booking_days, booking_start, booking_end, booking_timezone, booking_ahead_days, booking_notice_hours, referral_reward, cart_enabled, cart_template, cart_language, cart_delay_hours, cart_default_dial'

/** Lead capture settings, its public links and the approved WhatsApp templates to pick from. */
export async function GET() {
  try {
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const [{ data: cap }, { data: templates }, { data: acc }] = await Promise.all([
      db.from('lead_capture').select(COLS).eq('account_id', accountId).maybeSingle(),
      db.from('message_templates').select('name, language, body_text').eq('account_id', accountId).eq('status', 'Approved').order('name'),
      db.from('accounts').select('name').eq('id', accountId).maybeSingle(),
    ])
    const { buyerOrigin } = await import('@/lib/store/domains')
    const origin = await buyerOrigin(db, accountId)
    const shop = await db.from('lead_capture').select('shop_url').eq('account_id', accountId).maybeSingle()
    const links = cap ? { form: `${origin}/f/${cap.token}`, quote: `${origin}/q/${cap.token}`, booking: `${origin}/b/${cap.token}` } : null
    return NextResponse.json({
      capture: cap ? { ...cap, token: undefined } : null,
      links,
      shop_url: shop.error ? null : ((shop.data?.shop_url as string | null) ?? null),
      shop_ready: !shop.error,
      business: acc?.name ?? null,
      templates: (templates ?? []).map((t) => ({ name: t.name, language: t.language, body: String(t.body_text ?? '').slice(0, 300) })),
    })
  } catch (err) {
    return toErrorResponse(err)
  }
}

/** Make the links (or new ones: the old addresses stop working). */
export async function POST() {
  try {
    const ctx = await requireRole('admin')
    const { error } = await supabaseAdmin()
      .from('lead_capture')
      .upsert({ account_id: ctx.accountId, token: newShareToken(), enabled: true, updated_at: new Date().toISOString() }, { onConflict: 'account_id' })
    if (error) return NextResponse.json({ error: error.message }, { status: 500 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}

const TEXT = { title: 120, intro: 400, thank_you: 300, reply_template: 120, reply_language: 20, referral_reward: 200, cart_template: 120 } as const

export async function PATCH(request: Request) {
  try {
    const ctx = await requireRole('admin')
    const b = (await request.json().catch(() => null)) as Record<string, unknown> | null
    const patch: Record<string, unknown> = { updated_at: new Date().toISOString() }
    for (const k of ['enabled', 'ask_company', 'ask_country', 'quote_enabled', 'reply_enabled', 'booking_enabled', 'cart_enabled'] as const) if (typeof b?.[k] === 'boolean') patch[k] = b[k]
    for (const [k, max] of Object.entries(TEXT)) if (typeof b?.[k] === 'string') patch[k] = (b[k] as string).trim().slice(0, max) || null
    if (typeof b?.quote_currency === 'string' && /^[A-Z]{3}$/.test(b.quote_currency)) patch.quote_currency = b.quote_currency
    if (Array.isArray(b?.booking_kinds)) {
      const kinds = [...new Set(b.booking_kinds.filter((k): k is string => typeof k === 'string').map((k) => k.trim().slice(0, 40)).filter(Boolean))].slice(0, 6)
      if (kinds.length) patch.booking_kinds = kinds
    }
    if (Array.isArray(b?.booking_days)) {
      const days = [...new Set(b.booking_days.map(Number).filter((d) => Number.isInteger(d) && d >= 0 && d <= 6))].sort()
      if (days.length) patch.booking_days = days
    }
    const int = (k: string, lo: number, hi: number) => {
      const v = Number(b?.[k])
      if (b?.[k] !== undefined && Number.isInteger(v) && v >= lo && v <= hi) patch[k] = v
    }
    int('booking_minutes', 10, 240)
    int('booking_start', 0, 1439)
    int('booking_end', 1, 1440)
    int('booking_ahead_days', 1, 90)
    int('booking_notice_hours', 0, 168)
    int('cart_delay_hours', 0, 72)
    if (typeof b?.cart_default_dial === 'string' && /^\d{1,4}$/.test(b.cart_default_dial)) patch.cart_default_dial = b.cart_default_dial
    if (patch.cart_enabled === true || typeof patch.cart_template === 'string') {
      const db = supabaseAdmin()
      const { data: cur } = await db.from('lead_capture').select('cart_template').eq('account_id', ctx.accountId).maybeSingle()
      const name = (patch.cart_template as string | undefined) ?? (cur?.cart_template as string | null)
      if (name) {
        const { data: t } = await db.from('message_templates').select('language').eq('account_id', ctx.accountId).eq('name', name).eq('status', 'Approved').maybeSingle()
        if (!t) return NextResponse.json({ error: 'That template is not approved by WhatsApp yet.' }, { status: 400 })
        patch.cart_language = t.language ?? 'en'
      }
    }
    if (typeof b?.booking_timezone === 'string') {
      try {
        new Intl.DateTimeFormat('en', { timeZone: b.booking_timezone })
        patch.booking_timezone = b.booking_timezone
      } catch {
        return NextResponse.json({ error: 'Unknown time zone.' }, { status: 400 })
      }
    }
    if (patch.reply_enabled === true || typeof patch.reply_template === 'string') {
      const db = supabaseAdmin()
      const { data: cur } = await db.from('lead_capture').select('reply_template').eq('account_id', ctx.accountId).maybeSingle()
      const name = (patch.reply_template as string | undefined) ?? (cur?.reply_template as string | null)
      if (patch.reply_enabled === true && !name) return NextResponse.json({ error: 'Pick an approved WhatsApp template first.' }, { status: 400 })
      if (name) {
        const { data: t } = await db.from('message_templates').select('language').eq('account_id', ctx.accountId).eq('name', name).eq('status', 'Approved').maybeSingle()
        if (!t) return NextResponse.json({ error: 'That template is not approved by WhatsApp yet.' }, { status: 400 })
        if (!patch.reply_language) patch.reply_language = t.language ?? 'en'
      }
    }
    if (typeof b?.shop_url === 'string') {
      const u = b.shop_url.trim()
      if (!u) patch.shop_url = null
      else {
        let ok = false
        try {
          const url = new URL(u.startsWith('http') ? u : `https://${u}`)
          // No user@ part: an email typed or autofilled here would parse as a URL.
          ok = url.protocol === 'https:' && !url.username && !url.password && !!url.hostname.includes('.') && url.href.length <= 300
          if (ok) patch.shop_url = url.href.replace(/\/$/, '')
        } catch {
          ok = false
        }
        if (!ok) return NextResponse.json({ error: 'Enter a full https:// shop address, e.g. https://yourshop.com' }, { status: 400 })
      }
    }
    const { data, error } = await supabaseAdmin().from('lead_capture').update(patch).eq('account_id', ctx.accountId).select('account_id').maybeSingle()
    if (error) return NextResponse.json({ error: /shop_url/.test(error.message) ? 'Run migration 115 first.' : error.message }, { status: 500 })
    if (!data) return NextResponse.json({ error: 'Make your links first.' }, { status: 404 })
    return NextResponse.json({ ok: true })
  } catch (err) {
    return toErrorResponse(err)
  }
}
