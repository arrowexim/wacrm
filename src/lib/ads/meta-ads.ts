// ============================================================
// Meta Marketing API: create a paused campaign → ad set → creative →
// ad, start/pause it, and read its results.
//
// Goals:
//   traffic       people click to a website (link_url)
//   whatsapp      people start a WhatsApp chat with the Page's number
//   app_installs  people install the mobile app (needs the app's Meta
//                 app ID and store link)
// ============================================================

const GRAPH = 'https://graph.facebook.com/v21.0'
type Fetch = typeof fetch

export type Goal = 'traffic' | 'whatsapp' | 'app_installs'

async function call<T>(path: string, token: string, opts: { method?: 'GET' | 'POST'; params?: Record<string, unknown>; f?: Fetch } = {}): Promise<T> {
  const f = opts.f ?? fetch
  const method = opts.method ?? 'GET'
  const url = new URL(`${GRAPH}/${path.replace(/^\//, '')}`)
  const flat: Record<string, string> = {}
  for (const [k, v] of Object.entries(opts.params ?? {})) if (v !== undefined && v !== null) flat[k] = typeof v === 'string' ? v : JSON.stringify(v)
  let body: URLSearchParams | undefined
  if (method === 'GET') {
    for (const [k, v] of Object.entries(flat)) url.searchParams.set(k, v)
    url.searchParams.set('access_token', token)
  } else body = new URLSearchParams({ ...flat, access_token: token })
  const res = await f(url, { method, body, signal: AbortSignal.timeout(60_000) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string; error_user_title?: string; error_user_msg?: string } }
  if (!res.ok || j.error) throw new Error(j.error?.error_user_msg || j.error?.message || `Meta returned ${res.status}`)
  return j
}

export interface AdAccountInfo {
  id: string
  name: string
  currency: string
  status: number
}
export interface PageInfo {
  id: string
  name: string
  instagram_id: string | null
  instagram_username: string | null
}

export async function listAdAccounts(token: string, f?: Fetch): Promise<AdAccountInfo[]> {
  const r = await call<{ data: { id: string; name: string; currency: string; account_status: number }[] }>('me/adaccounts', token, {
    params: { fields: 'id,name,currency,account_status', limit: '50' },
    f,
  })
  return r.data.map((a) => ({ id: a.id, name: a.name, currency: a.currency, status: a.account_status }))
}

export async function listPages(token: string, f?: Fetch): Promise<PageInfo[]> {
  const r = await call<{ data: { id: string; name: string; instagram_business_account?: { id: string; username?: string } }[] }>('me/accounts', token, {
    params: { fields: 'id,name,instagram_business_account{id,username}', limit: '50' },
    f,
  })
  return r.data.map((p) => ({ id: p.id, name: p.name, instagram_id: p.instagram_business_account?.id ?? null, instagram_username: p.instagram_business_account?.username ?? null }))
}

/** Upload an image by URL to the ad account's image library → hash. */
export async function uploadImage(act: string, token: string, imageUrl: string, f?: Fetch): Promise<string> {
  const ff = f ?? fetch
  const img = await ff(imageUrl, { signal: AbortSignal.timeout(30_000) })
  if (!img.ok) throw new Error(`Could not download the ad image (${img.status})`)
  const bytes = Buffer.from(await img.arrayBuffer()).toString('base64')
  const r = await call<{ images: Record<string, { hash: string }> }>(`${act}/adimages`, token, { method: 'POST', params: { bytes }, f })
  const first = Object.values(r.images ?? {})[0]
  if (!first?.hash) throw new Error('Meta did not accept the image')
  return first.hash
}

export interface MetaCampaignInput {
  act: string // act_123
  pageId: string
  instagramId?: string | null
  name: string
  goal: Goal
  dailyBudget: number // in the ad account currency
  currency?: string | null // the ad account's
  countries: string[]
  ageMin: number
  headline: string
  primaryText: string
  description?: string | null
  imageUrl: string
  linkUrl?: string | null
  appStoreUrl?: string | null
  appId?: string | null // the mobile app's Meta app ID
  payer: string // shown as "paid for by" for EU ads
}

/** Currencies Meta counts in whole units (no cents). */
const WHOLE = new Set(['CLP', 'COP', 'CRC', 'HUF', 'ISK', 'IDR', 'JPY', 'KRW', 'PYG', 'TWD', 'VND'])

/** Minor units: Meta budgets are in cents/paise, or whole units for currencies without them. */
export const toMinor = (amount: number, currency?: string | null) => Math.round(amount * (WHOLE.has((currency ?? '').toUpperCase()) ? 1 : 100))

const EU = new Set(['AT', 'BE', 'BG', 'HR', 'CY', 'CZ', 'DK', 'EE', 'FI', 'FR', 'DE', 'GR', 'HU', 'IE', 'IT', 'LV', 'LT', 'LU', 'MT', 'NL', 'PL', 'PT', 'RO', 'SK', 'SI', 'ES', 'SE'])

export function goalSpec(goal: Goal) {
  if (goal === 'whatsapp') return { objective: 'OUTCOME_ENGAGEMENT', optimization: 'CONVERSATIONS', destination: 'WHATSAPP', cta: 'WHATSAPP_MESSAGE' }
  if (goal === 'app_installs') return { objective: 'OUTCOME_APP_PROMOTION', optimization: 'APP_INSTALLS', destination: undefined, cta: 'INSTALL_MOBILE_APP' }
  return { objective: 'OUTCOME_TRAFFIC', optimization: 'LINK_CLICKS', destination: 'WEBSITE', cta: 'LEARN_MORE' }
}

/** Build everything paused at the campaign level. Returns Meta IDs. */
export async function createMetaCampaign(token: string, x: MetaCampaignInput, f?: Fetch): Promise<{ campaign_id: string; adset_id: string; creative_id: string; ad_id: string }> {
  const g = goalSpec(x.goal)
  if (x.goal === 'traffic' && !x.linkUrl) throw new Error('Add the website link people should visit')
  if (x.goal === 'app_installs' && (!x.appId || !x.appStoreUrl)) throw new Error('App installs need the app store link and the app’s Meta app ID')

  const campaign = await call<{ id: string }>(`${x.act}/campaigns`, token, {
    method: 'POST',
    params: { name: x.name, objective: g.objective, status: 'PAUSED', special_ad_categories: [], is_adset_budget_sharing_enabled: false },
    f,
  })
  const eu = x.countries.some((c) => EU.has(c))
  const promoted =
    x.goal === 'whatsapp' ? { page_id: x.pageId } : x.goal === 'app_installs' ? { application_id: x.appId, object_store_url: x.appStoreUrl } : undefined
  const adset = await call<{ id: string }>(`${x.act}/adsets`, token, {
    method: 'POST',
    params: {
      name: `${x.name} · ad set`,
      campaign_id: campaign.id,
      daily_budget: String(toMinor(x.dailyBudget, x.currency)),
      billing_event: 'IMPRESSIONS',
      optimization_goal: g.optimization,
      bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
      ...(g.destination ? { destination_type: g.destination } : {}),
      ...(promoted ? { promoted_object: promoted } : {}),
      targeting: { geo_locations: { countries: x.countries }, age_min: x.ageMin, targeting_automation: { advantage_audience: 1 } },
      ...(eu ? { dsa_beneficiary: x.payer, dsa_payor: x.payer } : {}),
      status: 'ACTIVE',
    },
    f,
  })
  const hash = await uploadImage(x.act, token, x.imageUrl, f)
  const link = x.goal === 'whatsapp' ? 'https://api.whatsapp.com/send' : x.goal === 'app_installs' ? x.appStoreUrl! : x.linkUrl!
  const creative = await call<{ id: string }>(`${x.act}/adcreatives`, token, {
    method: 'POST',
    params: {
      name: `${x.name} · creative`,
      object_story_spec: {
        page_id: x.pageId,
        ...(x.instagramId ? { instagram_user_id: x.instagramId } : {}),
        link_data: {
          image_hash: hash,
          link,
          message: x.primaryText,
          name: x.headline,
          ...(x.description ? { description: x.description } : {}),
          call_to_action: x.goal === 'whatsapp' ? { type: g.cta, value: { app_destination: 'WHATSAPP' } } : { type: g.cta, value: { link } },
        },
      },
    },
    f,
  })
  const ad = await call<{ id: string }>(`${x.act}/ads`, token, {
    method: 'POST',
    params: { name: `${x.name} · ad`, adset_id: adset.id, creative: { creative_id: creative.id }, status: 'ACTIVE' },
    f,
  })
  return { campaign_id: campaign.id, adset_id: adset.id, creative_id: creative.id, ad_id: ad.id }
}

export async function setCampaignStatus(token: string, campaignId: string, status: 'ACTIVE' | 'PAUSED', f?: Fetch): Promise<void> {
  await call(campaignId, token, { method: 'POST', params: { status }, f })
}

export interface AdStats {
  spend: number
  impressions: number
  clicks: number
  ctr: number
  cpc: number
  results: number
  review?: string
}

const RESULT_ACTIONS = ['link_click', 'onsite_conversion.messaging_conversation_started_7d', 'mobile_app_install', 'app_install', 'lead']

export async function campaignStats(token: string, campaignId: string, f?: Fetch): Promise<AdStats> {
  const r = await call<{ data: { spend?: string; impressions?: string; clicks?: string; ctr?: string; cpc?: string; actions?: { action_type: string; value: string }[] }[] }>(
    `${campaignId}/insights`,
    token,
    { params: { fields: 'spend,impressions,clicks,ctr,cpc,actions', date_preset: 'maximum' }, f },
  )
  const d = r.data[0] ?? {}
  const results = (d.actions ?? []).filter((a) => RESULT_ACTIONS.includes(a.action_type)).reduce((n, a) => Math.max(n, Number(a.value) || 0), 0)
  let review: string | undefined
  try {
    const c = await call<{ effective_status?: string }>(campaignId, token, { params: { fields: 'effective_status' }, f })
    review = c.effective_status
  } catch {
    /* optional */
  }
  return {
    spend: Number(d.spend ?? 0),
    impressions: Number(d.impressions ?? 0),
    clicks: Number(d.clicks ?? 0),
    ctr: Number(d.ctr ?? 0),
    cpc: Number(d.cpc ?? 0),
    results,
    review,
  }
}
