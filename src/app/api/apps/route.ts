import { NextResponse } from 'next/server'
import type { SupabaseClient } from '@supabase/supabase-js'
import { getCurrentAccount, toErrorResponse } from '@/lib/auth/account'
import { supabaseAdmin } from '@/lib/automations/admin-client'

// Which apps this business has set up. Each check is a light count;
// a check that fails (table not there yet) just reads as "not set up".

type Filter = { col: string; op: 'eq' | 'notnull'; value?: unknown }

async function has(db: SupabaseClient, table: string, accountId: string, f?: Filter): Promise<boolean> {
  try {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    let q: any = db.from(table).select('account_id', { count: 'exact', head: true }).eq('account_id', accountId)
    if (f?.op === 'eq') q = q.eq(f.col, f.value)
    if (f?.op === 'notnull') q = q.not(f.col, 'is', null)
    const { count, error } = (await q) as { count: number | null; error: unknown }
    return !error && (count ?? 0) > 0
  } catch {
    return false
  }
}

export async function GET() {
  try {
    // Membership is checked here; the counts then read with the service
    // client (some tables hide secret columns from members), always by account.
    const { accountId } = await getCurrentAccount()
    const db = supabaseAdmin()
    const [kinds, link, checks] = await Promise.all([
      db.from('sales_channels').select('kind').eq('account_id', accountId).then((r) => new Set(((r.data ?? []) as { kind: string }[]).map((x) => x.kind))),
      db.from('catalogue_links').select('store_content').eq('account_id', accountId).maybeSingle().then((r) => (r.data?.store_content ?? {}) as { prefs?: { ga4?: string; meta_pixel?: string }; embeds?: { whatsapp?: { on?: boolean } } }),
      Promise.all([
        has(db, 'whatsapp_config', accountId),
        has(db, 'ai_configs', accountId, { col: 'is_active', op: 'eq', value: true }),
        has(db, 'store_payments', accountId, { col: 'checkout_enabled', op: 'eq', value: true }),
        has(db, 'store_domains', accountId, { col: 'verified_at', op: 'notnull' }),
        has(db, 'social_pages', accountId),
        has(db, 'social_threads', accountId),
        has(db, 'social_linkedin', accountId),
        has(db, 'social_pinterest', accountId),
        has(db, 'social_tiktok', accountId),
        has(db, 'social_youtube', accountId),
        has(db, 'social_google', accountId),
        has(db, 'ad_accounts', accountId),
        has(db, 'email_sender_configs', accountId),
        has(db, 'email_verifier_configs', accountId),
        has(db, 'lead_capture', accountId),
        has(db, 'api_keys', accountId),
        has(db, 'webhook_endpoints', accountId),
      ]),
    ])
    const [whatsapp, ai_bot, paypal_checkout, domain, facebook, threads, linkedin, pinterest, tiktok, youtube, google_business, ads, email_sending, email_verify, lead_capture, api, webhooks] = checks
    const connected: Record<string, boolean> = {
      whatsapp, ai_bot, paypal_checkout, domain, facebook, threads, linkedin, pinterest, tiktok, youtube, google_business, ads, email_sending, email_verify, lead_capture, api, webhooks,
      ai_connectors: ai_bot,
      chat_button: !!link.embeds?.whatsapp?.on,
      ga4: !!link.prefs?.ga4,
      meta_pixel: !!link.prefs?.meta_pixel,
      wix: kinds.has('wix'), shopify: kinds.has('shopify'), woocommerce: kinds.has('woocommerce'), etsy: kinds.has('etsy'), ebay: kinds.has('ebay'), amazon: kinds.has('amazon'), walmart: kinds.has('walmart'),
      tiktok_shop: kinds.has('tiktok'), bigcommerce: kinds.has('bigcommerce'), squarespace: kinds.has('squarespace'),
    }
    return NextResponse.json({ connected })
  } catch (err) {
    return toErrorResponse(err)
  }
}
