// ============================================================
// Ads app: AI ad copy, ready-made campaign plans, launching on Meta
// (always paused — an admin starts it), start/pause and stats.
// Google and Apple campaigns are kept as ready drafts until their
// accounts are connected.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt } from '@/lib/whatsapp/encryption'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { campaignStats, createMetaCampaign, setCampaignStatus, type Goal } from './meta-ads'
import { lockedAccounts } from '@/lib/billing/billing'

type Db = SupabaseClient
export type AdNetwork = 'meta' | 'google' | 'apple'
export const AD_NETWORKS: AdNetwork[] = ['meta', 'google', 'apple']
export const GOALS: Goal[] = ['traffic', 'whatsapp', 'app_installs']

export interface AdCampaign {
  id: string
  account_id: string
  network: AdNetwork
  name: string
  goal: Goal
  promote: string | null
  daily_budget: number
  currency: string | null
  countries: string[]
  age_min: number
  headline: string | null
  primary_text: string | null
  description: string | null
  keywords: string[]
  media: { url: string; type: 'image' | 'video' }[]
  link_url: string | null
  app_store_url: string | null
  status: 'draft' | 'paused' | 'active' | 'error' | 'ended'
  external: Record<string, string>
  stats: Record<string, number | string>
  stats_at: string | null
  last_error: string | null
}

export const COUNTRY_SETS: Record<string, string[]> = {
  'USA + Canada': ['US', 'CA'],
  'UK + Europe': ['GB', 'IE', 'FR', 'DE', 'NL', 'BE', 'IT', 'ES', 'PT', 'SE', 'DK', 'AT', 'CH', 'NO', 'PL'],
  'Africa (NG, GH, ZA)': ['NG', 'GH', 'ZA'],
  'UAE + Middle East': ['AE', 'SA', 'QA', 'KW', 'BH', 'OM'],
  Worldwide: ['US', 'GB', 'CA', 'AU', 'AE', 'SG', 'IN', 'ZA', 'NG', 'DE', 'FR', 'NL'],
  India: ['IN'],
}

export function cleanCountries(v: unknown): string[] {
  const list = Array.isArray(v) ? v.map((c) => String(c).trim().toUpperCase()).filter((c) => /^[A-Z]{2}$/.test(c)) : []
  return [...new Set(list)].slice(0, 50)
}

/** What a campaign still needs before it can be created on the network. */
export function campaignProblems(c: Pick<AdCampaign, 'network' | 'goal' | 'daily_budget' | 'countries' | 'headline' | 'primary_text' | 'media' | 'link_url' | 'app_store_url' | 'keywords'> & { app_id?: string | null }): string[] {
  const out: string[] = []
  if (!(c.daily_budget > 0)) out.push('Set a daily budget')
  if (!c.countries.length && c.network !== 'apple') out.push('Pick at least one country')
  if (c.network === 'meta') {
    if (!c.headline?.trim() || !c.primary_text?.trim()) out.push('Write the headline and ad text')
    if (!c.media.some((m) => m.type === 'image')) out.push('Add an ad image')
    if (c.goal === 'traffic' && !c.link_url) out.push('Add the website link')
    if (c.goal === 'app_installs' && (!c.app_store_url || !c.app_id)) out.push('App installs need the store link and the app’s Meta app ID')
  }
  if (c.network === 'google' && c.keywords.length < 3) out.push('Add at least 3 keywords')
  if (c.network === 'apple' && !c.app_store_url) out.push('Apple Ads need your App Store link')
  return out
}

/** AI copy for one ad: headline, text, description and search keywords. */
export async function writeAdCopy(
  db: Db,
  accountId: string,
  input: { promote: string; goal: Goal; network: AdNetwork; countries: string[] },
): Promise<{ headline: string; primary_text: string; description: string; keywords: string[] }> {
  const config = await loadAiConfig(db, accountId, { requireActive: false })
  if (!config) throw new Error('Set up AI in Settings → AI first')
  const { data: acct } = await db.from('accounts').select('name').eq('id', accountId).maybeSingle()
  const where = input.countries.length ? input.countries.join(', ') : 'worldwide'
  const system = [
    `You write paid ads for ${acct?.name ?? 'a business'}. Network: ${input.network === 'meta' ? 'Facebook and Instagram' : input.network === 'google' ? 'Google Search' : 'Apple App Store search'}.`,
    `Goal: ${input.goal === 'whatsapp' ? 'start a WhatsApp chat' : input.goal === 'app_installs' ? 'install the app' : 'visit the website'}. Audience countries: ${where}.`,
    'Only use facts you are given. No invented prices, discounts, reviews, awards or guarantees. No "best in the world" claims.',
    'Reply with JSON only: {"headline": max 40 chars, "primary_text": 2-4 short lines max 400 chars with a clear call to action, "description": max 30 chars, "keywords": 10-15 search keywords buyers type}.',
  ].join('\n')
  const r = await generateReply({ config, systemPrompt: system, messages: [{ role: 'user', content: input.promote.slice(0, 1500) }] })
  const m = r.text.match(/\{[\s\S]*\}/)
  if (!m) throw new Error('AI did not return ad copy, try again')
  const j = JSON.parse(m[0]) as { headline?: string; primary_text?: string; description?: string; keywords?: unknown }
  return {
    headline: String(j.headline ?? '').slice(0, 60),
    primary_text: String(j.primary_text ?? '').slice(0, 1000),
    description: String(j.description ?? '').slice(0, 60),
    keywords: Array.isArray(j.keywords) ? j.keywords.map((k) => String(k).trim().toLowerCase()).filter(Boolean).slice(0, 25) : [],
  }
}

export async function metaAccount(db: Db, accountId: string) {
  const { data } = await db.from('ad_accounts').select('*').eq('account_id', accountId).eq('network', 'meta').maybeSingle()
  if (!data?.token_encrypted || !data.external_id || !data.page_id) return null
  return { ...data, token: decrypt(data.token_encrypted as string) } as { external_id: string; page_id: string; instagram_id: string | null; currency: string | null; name: string | null; token: string }
}

/** Create a Meta campaign from a draft (paused). */
export async function launchOnMeta(db: Db, c: AdCampaign): Promise<AdCampaign> {
  const acc = await metaAccount(db, c.account_id)
  if (!acc) throw new Error('Connect your Meta ad account first')
  if (c.currency && acc.currency && c.currency !== acc.currency) {
    throw new Error(`This budget is in ${c.currency} but the ad account bills in ${acc.currency}. Edit the draft and save the budget again.`)
  }
  const { data: a } = await db.from('accounts').select('name').eq('id', c.account_id).maybeSingle()
  try {
    const ids = await createMetaCampaign(acc.token, {
      act: acc.external_id,
      pageId: acc.page_id,
      instagramId: acc.instagram_id,
      name: c.name,
      goal: c.goal,
      dailyBudget: Number(c.daily_budget),
      currency: acc.currency,
      countries: c.countries,
      ageMin: c.age_min,
      headline: c.headline ?? '',
      primaryText: c.primary_text ?? '',
      description: c.description,
      imageUrl: c.media.find((m) => m.type === 'image')!.url,
      linkUrl: c.link_url,
      appStoreUrl: c.app_store_url,
      appId: c.external?.app_id ?? null,
      payer: (a?.name as string | undefined) ?? 'Advertiser',
    })
    const patch = { status: 'paused', currency: acc.currency, external: { ...c.external, ...ids }, last_error: null, updated_at: new Date().toISOString() }
    await db.from('ad_campaigns').update(patch).eq('id', c.id)
    return { ...c, ...patch } as AdCampaign
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Meta refused the campaign'
    await db.from('ad_campaigns').update({ last_error: msg.slice(0, 500), updated_at: new Date().toISOString() }).eq('id', c.id)
    throw new Error(msg)
  }
}

export async function setStatus(db: Db, c: AdCampaign, on: boolean): Promise<void> {
  if (c.network !== 'meta' || !c.external?.campaign_id) throw new Error('This campaign is not live on the network yet')
  const acc = await metaAccount(db, c.account_id)
  if (!acc) throw new Error('Connect your Meta ad account first')
  await setCampaignStatus(acc.token, c.external.campaign_id, on ? 'ACTIVE' : 'PAUSED')
  await db.from('ad_campaigns').update({ status: on ? 'active' : 'paused', last_error: null, updated_at: new Date().toISOString() }).eq('id', c.id)
}

/** Refresh results for an account's live Meta campaigns. */
export async function syncStats(db: Db, accountId: string, olderThanMs = 0): Promise<number> {
  const acc = await metaAccount(db, accountId)
  if (!acc) return 0
  const { data } = await db.from('ad_campaigns').select('id, external, stats_at').eq('account_id', accountId).eq('network', 'meta').in('status', ['paused', 'active']).limit(100)
  let n = 0
  for (const c of data ?? []) {
    const cid = (c.external as Record<string, string>)?.campaign_id
    if (!cid) continue
    if (olderThanMs && c.stats_at && Date.now() - new Date(c.stats_at as string).getTime() < olderThanMs) continue
    try {
      const s = await campaignStats(acc.token, cid)
      await db.from('ad_campaigns').update({ stats: s, stats_at: new Date().toISOString() }).eq('id', c.id)
      n++
    } catch (err) {
      console.warn('[ads] stats failed', err instanceof Error ? err.message : err)
    }
  }
  return n
}

/** Cron: refresh stats hourly for every account with a Meta ad account. */
export async function runAdsCron(db: Db): Promise<number> {
  const { data } = await db.from('ad_accounts').select('account_id').eq('network', 'meta').eq('status', 'connected').limit(200)
  const locked = await lockedAccounts(db, (data ?? []).map((a) => a.account_id as string))
  let n = 0
  for (const a of data ?? []) {
    if (locked.has(a.account_id as string)) continue
    n += await syncStats(db, a.account_id as string, 3600_000).catch(() => 0)
  }
  return n
}
