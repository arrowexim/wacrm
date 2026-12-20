// ============================================================
// Social marketing: publish posts, write captions with AI, run the
// schedule and the daily auto post, and turn buying comments into
// leads with a private reply.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { loadAiConfig } from '@/lib/ai/config'
import { generateReply } from '@/lib/ai/generate'
import { alertOwner } from '@/lib/sales/owner-alert'
import { logActivity } from '@/lib/leads/workflow'
import { lockedAccounts } from '@/lib/billing/billing'
import { publishFacebook, publishInstagram, privateReply, resumeInstagram, type Media, type NetworkResult } from './meta-publish'
import { publishThreads, refreshToken, resumeThreads } from './threads'
import { publishLinkedin, refreshLinkedinToken } from './linkedin'
import { publishPinterest, refreshPinterestToken } from './pinterest'
import { publishTiktok, refreshTiktokToken, resumeTiktok, tiktokChoiceProblems, type TiktokChoice, type TiktokMode } from './tiktok'
import { googleAccessToken, publishGoogle } from './google-business'
import { publishYoutube, type YoutubeChoice, type YtPrivacy } from './youtube'
import { appFor } from './platform-apps'

type Db = SupabaseClient
export const NETWORKS = ['facebook', 'instagram', 'threads', 'linkedin', 'pinterest', 'google', 'tiktok', 'youtube'] as const
export type Network = (typeof NETWORKS)[number]

export interface SocialPost {
  id: string
  account_id: string
  page_id: string | null
  caption: string
  media: Media[]
  networks: Network[]
  status: 'draft' | 'scheduled' | 'publishing' | 'published' | 'partial' | 'failed'
  scheduled_at: string | null
  published_at: string | null
  results: Partial<Record<Network, NetworkResult>>
  source: 'manual' | 'auto'
  product_id: string | null
  options?: { tiktok?: TiktokChoice; youtube?: YoutubeChoice } | null
}

export interface SocialSettings {
  auto_enabled: boolean
  auto_time: string
  auto_timezone: string
  auto_networks: Network[]
  auto_review: boolean
  auto_last_on: string | null
  brand_voice: string | null
  cta: string | null
  comment_leads: boolean
  comment_reply: string | null
}

export const DEFAULT_SETTINGS: SocialSettings = {
  auto_enabled: false,
  auto_time: '18:00',
  auto_timezone: 'Asia/Kolkata',
  auto_networks: ['facebook', 'instagram'],
  auto_review: false,
  auto_last_on: null,
  brand_voice: null,
  cta: null,
  comment_leads: true,
  comment_reply: null,
}

export const DEFAULT_COMMENT_REPLY =
  "Hi! Thanks for your interest 🙏 We've sent you the details here. Tell us what you're looking for and we'll share prices and photos."

export function cleanMedia(v: unknown): Media[] {
  if (!Array.isArray(v)) return []
  return v
    .filter((m): m is Media => !!m && typeof m === 'object' && typeof (m as Media).url === 'string' && /^https:\/\//.test((m as Media).url))
    .map((m): Media => ({ url: m.url.slice(0, 1000), type: m.type === 'video' ? 'video' : 'image' }))
    .slice(0, 10)
}

export function cleanNetworks(v: unknown): Network[] {
  const list = Array.isArray(v) ? v.filter((n): n is Network => (NETWORKS as readonly string[]).includes(String(n))) : []
  return [...new Set(list)]
}

/** What a post can't do, so the composer can warn before saving. */
export function postProblems(caption: string, media: Media[], networks: Network[], options?: SocialPost['options']): string[] {
  const out: string[] = []
  if (networks.includes('tiktok')) out.push(...tiktokChoiceProblems(options?.tiktok))
  if (!networks.length) out.push('Pick at least one network')
  if (networks.includes('instagram') && !media.length) out.push('Instagram needs a photo or video')
  if (networks.includes('instagram') && caption.length > 2200) out.push('Instagram captions are limited to 2,200 characters')
  if (networks.includes('instagram') && (caption.match(/#/g) ?? []).length > 30) out.push('Instagram allows at most 30 hashtags')
  if (networks.includes('pinterest') && !media.some((m) => m.type === 'image')) out.push('Pinterest needs a photo')
  if (networks.includes('tiktok') && !media.length) out.push('TikTok needs a video or photos')
  if (networks.includes('youtube') && !media.some((m) => m.type === 'video')) out.push('YouTube needs a video')
  if (networks.includes('threads') && media.length > 20) out.push('Threads allows at most 20 photos or videos')
  if (!caption.trim() && !media.length) out.push('Write something or add a photo')
  return out
}

async function pageFor(db: Db, accountId: string, pageRowId: string | null) {
  let q = db.from('social_pages').select('id, page_id, instagram_id, token_encrypted, status').eq('account_id', accountId)
  if (pageRowId) q = q.eq('id', pageRowId)
  const { data } = await q.order('created_at').limit(1).maybeSingle()
  return data as { id: string; page_id: string; instagram_id: string | null; token_encrypted: string } | null
}

function overallStatus(networks: Network[], results: SocialPost['results']): SocialPost['status'] {
  const done = networks.filter((n) => results[n]?.id).length
  const pending = networks.some((n) => results[n]?.pending)
  if (pending) return 'publishing'
  if (done === networks.length) return 'published'
  return done > 0 ? 'partial' : 'failed'
}

export interface ThreadsAccount {
  threads_user_id: string
  token_encrypted: string
  token_expires_at: string | null
  username: string | null
}

export async function threadsFor(db: Db, accountId: string): Promise<ThreadsAccount | null> {
  const { data } = await db
    .from('social_threads')
    .select('threads_user_id, token_encrypted, token_expires_at, username, status')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data?.token_encrypted || !data.threads_user_id || data.status !== 'connected') return null
  return data as ThreadsAccount
}

/** The LinkedIn author (member or company Page) and a live token. */
export async function linkedinFor(db: Db, accountId: string): Promise<{ author: string; token: string } | null> {
  const { data } = await db
    .from('social_linkedin')
    .select('member_urn, org_urn, post_as, token_encrypted, status')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data?.token_encrypted || data.status !== 'connected') return null
  const author = data.post_as === 'organization' && data.org_urn ? (data.org_urn as string) : (data.member_urn as string | null)
  return author ? { author, token: decrypt(data.token_encrypted as string) } : null
}

/** Publish one post now (or finish one Meta was still processing). */
export async function publishPost(db: Db, postId: string): Promise<SocialPost> {
  const { data } = await db.from('social_posts').select('*').eq('id', postId).maybeSingle()
  if (!data) throw new Error('Post not found')
  const post = data as SocialPost
  const results: SocialPost['results'] = { ...(post.results ?? {}) }
  const metaNets = post.networks.filter((n) => (n === 'facebook' || n === 'instagram') && !results[n]?.id)
  const page = metaNets.length ? await pageFor(db, post.account_id, post.page_id) : null
  await db.from('social_posts').update({ status: 'publishing', ...(page ? { page_id: page.id } : {}), updated_at: new Date().toISOString() }).eq('id', post.id)
  if (metaNets.length && !page) {
    for (const n of metaNets) results[n] = { error: 'Connect your Facebook Page first (Social → Settings)' }
  } else if (page) {
    const token = decrypt(page.token_encrypted)
    for (const n of metaNets) {
      if (n === 'facebook') results.facebook = await publishFacebook(page.page_id, token, post.caption, post.media)
      if (n === 'instagram') {
        if (!page.instagram_id) results.instagram = { error: 'No Instagram account is linked to this Facebook Page' }
        else if (results.instagram?.pending) results.instagram = await resumeInstagram(page.instagram_id, token, results.instagram.pending)
        else results.instagram = await publishInstagram(page.instagram_id, token, post.caption, post.media)
      }
    }
  }
  if (post.networks.includes('threads') && !results.threads?.id) {
    const th = await threadsFor(db, post.account_id)
    if (!th) results.threads = { error: 'Connect Threads first (Social → Settings)' }
    else {
      const token = decrypt(th.token_encrypted)
      results.threads = results.threads?.pending
        ? await resumeThreads(th.threads_user_id, token, results.threads.pending)
        : await publishThreads(th.threads_user_id, token, post.caption, post.media)
    }
  }
  if (post.networks.includes('linkedin') && !results.linkedin?.id) {
    const li = await linkedinFor(db, post.account_id)
    results.linkedin = li ? await publishLinkedin(li.author, li.token, post.caption, post.media) : { error: 'Connect LinkedIn first (Social → Settings)' }
  }
  if (post.networks.includes('pinterest') && !results.pinterest?.id) {
    const { data: pin } = await db.from('social_pinterest').select('token_encrypted, board_id, default_link, status').eq('account_id', post.account_id).maybeSingle()
    results.pinterest =
      !pin?.token_encrypted || pin.status !== 'connected'
        ? { error: 'Connect Pinterest first (Social → Settings)' }
        : !pin.board_id
          ? { error: 'Pick a Pinterest board in Social → Settings' }
          : await publishPinterest(decrypt(pin.token_encrypted as string), pin.board_id as string, post.caption, post.media, pin.default_link as string | null)
  }
  if (post.networks.includes('google') && !results.google?.id) {
    const { data: g } = await db
      .from('social_google')
      .select('client_id, client_secret_encrypted, refresh_encrypted, gbp_account, location_name, default_link, status')
      .eq('account_id', post.account_id)
      .maybeSingle()
    if (!g?.refresh_encrypted || g.status !== 'connected') results.google = { error: 'Connect Google Business first (Social → Settings)' }
    else if (!g.location_name || !g.gbp_account) results.google = { error: 'Pick your Google Business location in Social → Settings' }
    else {
      try {
        const app = appFor('google', g.client_id as string | null, g.client_secret_encrypted as string | null)
        if (!app) throw new Error('No Google app set up — reconnect in Settings')
        const token = await googleAccessToken(app.id, app.secret, decrypt(g.refresh_encrypted as string))
        results.google = await publishGoogle(token, g.gbp_account as string, g.location_name as string, post.caption, post.media, g.default_link as string | null)
      } catch (err) {
        results.google = { error: err instanceof Error ? err.message : 'Google sign-in failed — reconnect in Settings' }
      }
    }
  }
  if (post.networks.includes('tiktok') && !results.tiktok?.id) {
    try {
      const tt = await tiktokFor(db, post.account_id)
      if (!tt) results.tiktok = { error: 'Connect TikTok first (Social → Settings)' }
      else
        results.tiktok = results.tiktok?.pending
          ? await resumeTiktok(tt.token, results.tiktok.pending)
          : await publishTiktok(tt.token, post.caption, post.media, tiktokOptions(post, tt.mode))
    } catch (err) {
      results.tiktok = { error: err instanceof Error ? err.message : 'TikTok sign-in failed — reconnect in Settings' }
    }
  }
  if (post.networks.includes('youtube') && !results.youtube?.id) {
    try {
      const yt = await youtubeFor(db, post.account_id)
      if (!yt) results.youtube = { error: 'Connect YouTube first (Social → Settings)' }
      else {
        const c = post.options?.youtube
        results.youtube = await publishYoutube(yt.token, post.caption, post.media, {
          privacy: c?.privacy ?? yt.privacy,
          madeForKids: c?.made_for_kids ?? false,
          title: c?.title ?? null,
        })
      }
    } catch (err) {
      results.youtube = { error: err instanceof Error ? err.message : 'YouTube sign-in failed — reconnect in Settings' }
    }
  }
  const status = overallStatus(post.networks, results)
  const patch = {
    results,
    status,
    published_at: status === 'published' || status === 'partial' ? new Date().toISOString() : post.published_at,
    updated_at: new Date().toISOString(),
  }
  await db.from('social_posts').update(patch).eq('id', post.id)
  if (status === 'failed' || status === 'partial') {
    const why = post.networks.map((n) => results[n]?.error && `${n}: ${results[n]?.error}`).filter(Boolean).join(' · ')
    await alertOwner({ accountId: post.account_id, kind: 'system', priority: 'high', title: 'A social post did not publish', message: why.slice(0, 300), click: '/social' })
  }
  return { ...post, ...patch } as SocialPost
}

/** AI caption: hook, short details, call to action, hashtags. */
export async function writeCaption(
  db: Db,
  accountId: string,
  input: { topic?: string; draft?: string; action?: 'write' | 'improve' | 'shorter' | 'hashtags'; product?: { name: string; description?: string | null; price?: number | null; currency?: string | null; url?: string | null } | null; settings?: Partial<SocialSettings> | null; network?: string },
): Promise<string> {
  const config = await loadAiConfig(db, accountId, { requireActive: false })
  if (!config) throw new Error('Set up AI in Settings → AI first')
  const { data: acct } = await db.from('accounts').select('name').eq('id', accountId).maybeSingle()
  const p = input.product
  const brief = [
    p ? `Product: ${p.name}` : '',
    p?.description ? `Details: ${p.description.slice(0, 800)}` : '',
    p?.price ? `Price: ${p.currency ?? ''} ${p.price}` : '',
    p?.url ? `Link: ${p.url}` : '',
    input.topic ? `Post idea: ${input.topic.slice(0, 600)}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const system = [
    `You write social media captions for ${acct?.name ?? 'a business'}.`,
    'Write ONE ready-to-post caption for Instagram and Facebook: a strong first line hook, 2–4 short lines of real benefits (no made-up claims, prices or facts beyond what you are given), a clear call to action, then 8–15 relevant hashtags on the last line.',
    'Use a few fitting emojis. Keep it under 1,500 characters. Reply with the caption only — no quotes, no notes.',
    input.settings?.brand_voice ? `Brand voice: ${input.settings.brand_voice}` : '',
    input.settings?.cta ? `Always end the text (before the hashtags) with this call to action: ${input.settings.cta}` : '',
  ]
    .filter(Boolean)
    .join('\n')
  const draft = input.draft?.trim().slice(0, 3000)
  const ask =
    draft && input.action === 'improve'
      ? `Rewrite this caption to sell better: stronger first line, clearer benefits, same facts, keep the call to action and hashtags.\n\n${draft}`
      : draft && input.action === 'shorter'
        ? `Make this caption about half as long. Keep the hook, the key facts, the call to action and 5–8 of the best hashtags.\n\n${draft}`
        : draft && input.action === 'hashtags'
          ? `Keep this caption word for word, and replace its hashtags with 12–15 better ones buyers search for, on the last line.\n\n${draft}`
          : [brief, draft ? `Notes from the owner:\n${draft}` : ''].filter(Boolean).join('\n\n')
  const r = await generateReply({ config, systemPrompt: system, messages: [{ role: 'user', content: ask || 'Write a post about our business.' }] })
  return r.text.trim().replace(/^["“]|["”]$/g, '')
}

export async function loadSettings(db: Db, accountId: string): Promise<SocialSettings> {
  const { data } = await db.from('social_settings').select('*').eq('account_id', accountId).maybeSingle()
  return { ...DEFAULT_SETTINGS, ...(data ?? {}) } as SocialSettings
}

/** Local date + minutes-of-day in a time zone. */
export function localNow(timeZone: string, now = new Date()): { date: string; minutes: number } {
  let tz = timeZone
  try {
    new Intl.DateTimeFormat('en-CA', { timeZone: tz })
  } catch {
    tz = 'UTC'
  }
  const parts = Object.fromEntries(
    new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
      .formatToParts(now)
      .map((p) => [p.type, p.value]),
  )
  return { date: `${parts.year}-${parts.month}-${parts.day}`, minutes: Number(parts.hour) * 60 + Number(parts.minute) }
}

/** Daily auto post for one account, if it's due. Returns what happened. */
export async function runAutoPost(db: Db, accountId: string, s: SocialSettings, now = new Date()): Promise<string> {
  const { date, minutes } = localNow(s.auto_timezone, now)
  const [h, m] = s.auto_time.split(':').map(Number)
  if (s.auto_last_on === date || minutes < (h || 0) * 60 + (m || 0)) return 'not due'
  // Claim today first so two cron runs can't both post.
  const { data: claimed } = await db
    .from('social_settings')
    .update({ auto_last_on: date })
    .eq('account_id', accountId)
    .or(`auto_last_on.is.null,auto_last_on.neq.${date}`)
    .select('account_id')
  if (!claimed?.length) return 'already done'

  // A product with a photo that wasn't auto-posted in the last 45 days.
  const since = new Date(now.getTime() - 45 * 864e5).toISOString()
  const { data: recent } = await db.from('social_posts').select('product_id').eq('account_id', accountId).not('product_id', 'is', null).gte('created_at', since).limit(1000)
  const used = new Set((recent ?? []).map((r) => r.product_id as string))
  const { data: products } = await db
    .from('products')
    .select('id, name, description, image_url, price, price_currency, page_url')
    .eq('account_id', accountId)
    .eq('active', true)
    .not('image_url', 'is', null)
    .limit(500)
  const pool = (products ?? []).filter((p) => /^https:\/\//.test(String(p.image_url)) && !used.has(p.id as string))
  const pick = (pool.length ? pool : (products ?? []).filter((p) => /^https:\/\//.test(String(p.image_url))))
  if (!pick.length) return 'no product photos'
  const product = pick[Math.floor(Math.random() * pick.length)]

  const caption = await writeCaption(db, accountId, {
    product: { name: product.name as string, description: product.description as string | null, price: product.price as number | null, currency: product.price_currency as string | null, url: product.page_url as string | null },
    settings: s,
  })
  const { data: post, error } = await db
    .from('social_posts')
    .insert({
      account_id: accountId,
      caption,
      media: [{ url: product.image_url, type: 'image' }],
      networks: s.auto_networks.length ? s.auto_networks : ['facebook', 'instagram'],
      status: s.auto_review ? 'draft' : 'scheduled',
      scheduled_at: now.toISOString(),
      source: 'auto',
      product_id: product.id,
    })
    .select('id')
    .single()
  if (error) throw new Error(error.message)
  if (s.auto_review) {
    await alertOwner({ accountId, kind: 'system', title: "Today's post is ready for your OK", message: `${product.name}: tap to review and publish.`, click: '/social' })
    return 'draft ready'
  }
  const done = await publishPost(db, post.id as string)
  return done.status
}

/** Cron: publish due posts, finish Instagram videos, run daily auto posts. */
export async function runSocialCron(db: Db, now = new Date()): Promise<{ published: number; auto: number }> {
  let published = 0
  const { data: due } = await db
    .from('social_posts')
    .select('id, account_id')
    .or(`and(status.eq.scheduled,scheduled_at.lte.${now.toISOString()}),status.eq.publishing`)
    .order('scheduled_at')
    .limit(25)
  const { data: autos } = await db.from('social_settings').select('*').eq('auto_enabled', true).limit(200)
  // Accounts whose trial or plan has ended keep their posts; nothing is published until they pay.
  const locked = await lockedAccounts(db, [...(due ?? []), ...(autos ?? [])].map((r) => r.account_id as string))
  for (const p of due ?? []) {
    if (locked.has(p.account_id as string)) continue
    try {
      await publishPost(db, p.id as string)
      published++
    } catch (err) {
      console.warn('[social] publish failed', err)
    }
  }
  let auto = 0
  for (const s of autos ?? []) {
    if (locked.has(s.account_id as string)) continue
    try {
      const r = await runAutoPost(db, s.account_id as string, { ...DEFAULT_SETTINGS, ...s } as SocialSettings, now)
      if (r !== 'not due' && r !== 'already done') auto++
    } catch (err) {
      console.warn('[social] auto post failed', err)
    }
  }
  await refreshThreadsTokens(db, now)
  await refreshLinkedinTokens(db, now)
  await refreshPinterestTokens(db, now)
  await refreshTiktokTokens(db, now)
  return { published, auto }
}

/** Threads tokens last 60 days: extend any that end within 10 days. */
export async function refreshThreadsTokens(db: Db, now = new Date()): Promise<number> {
  const soon = new Date(now.getTime() + 10 * 864e5).toISOString()
  const { data } = await db
    .from('social_threads')
    .select('account_id, token_encrypted, token_expires_at, connected_at')
    .eq('status', 'connected')
    .lte('token_expires_at', soon)
    .limit(100)
  let n = 0
  for (const row of data ?? []) {
    try {
      const r = await refreshToken(decrypt(row.token_encrypted as string))
      await db.from('social_threads').update({ token_encrypted: encrypt(r.token), token_expires_at: r.expiresAt, last_error: null, updated_at: now.toISOString() }).eq('account_id', row.account_id)
      n++
    } catch (err) {
      const expired = row.token_expires_at && new Date(row.token_expires_at as string) <= now
      await db
        .from('social_threads')
        .update({ last_error: err instanceof Error ? err.message.slice(0, 300) : 'Refresh failed', ...(expired ? { status: 'error' } : {}), updated_at: now.toISOString() })
        .eq('account_id', row.account_id)
      if (expired) await alertOwner({ accountId: row.account_id as string, kind: 'system', priority: 'high', title: 'Threads disconnected', message: 'Connect Threads again in Social → Settings.', click: '/social' })
    }
  }
  return n
}

const INTENT = /\b(price|prices|pricing|cost|how much|rate|rates|wholesale|bulk|moq|order|buy|interested|available|availability|ship|shipping|deliver|dm|inbox|whatsapp|details|info|catalog|catalogue|sample|quote|contact|number)\b|\?|💰|💲|📩/i

/** Does this comment sound like a buyer? */
export function isBuyingComment(text: string): boolean {
  return INTENT.test(text)
}

/** A comment on a post: buyers become a lead and get a private reply. */
export async function handleComment(
  db: Db,
  page: { id: string; account_id: string; page_id: string; instagram_id: string | null; token_encrypted: string },
  network: 'facebook' | 'instagram',
  c: { id: string; text: string; fromId?: string; fromName?: string },
): Promise<'ignored' | 'lead'> {
  if (!c.id || !c.text.trim() || c.fromId === page.page_id || c.fromId === page.instagram_id) return 'ignored'
  const s = await loadSettings(db, page.account_id)
  if (!s.comment_leads || !isBuyingComment(c.text)) return 'ignored'
  const { error: dup } = await db.from('social_comments').insert({ comment_id: c.id, account_id: page.account_id, network })
  if (dup) return 'ignored'

  const externalId = `${network === 'instagram' ? 'igc' : 'fbc'}:${c.fromId ?? c.id}`
  const { data: existing } = await db.from('leads').select('id, status').eq('account_id', page.account_id).eq('external_id', externalId).maybeSingle()
  let leadId = existing && existing.status !== 'won' && existing.status !== 'lost' ? (existing.id as string) : null
  const where = network === 'instagram' ? 'Instagram comment' : 'Facebook comment'
  if (!leadId) {
    const name = (c.fromName ? (network === 'instagram' ? `@${c.fromName}` : c.fromName) : `${network === 'instagram' ? 'Instagram' : 'Facebook'} buyer`).slice(0, 120)
    const { data, error } = await db
      .from('leads')
      .insert({
        account_id: page.account_id,
        name,
        source: network,
        source_detail: where,
        external_id: externalId,
        status: 'new',
        score: 'warm',
        interest: c.text.slice(0, 500),
        notes: `Reply in Meta Business Suite: https://business.facebook.com/latest/inbox/all?asset_id=${page.page_id}`,
        last_reply_at: new Date().toISOString(),
      })
      .select('id')
      .single()
    if (error) throw new Error(error.message)
    leadId = data.id as string
    await alertOwner({ accountId: page.account_id, kind: 'buyer', priority: 'high', title: `New buyer from a ${where.toLowerCase()}`, message: `${name}: ${c.text.slice(0, 160)}`, click: `/leads/${leadId}` })
  }
  await logActivity(db as never, { accountId: page.account_id, leadId, kind: 'reply', body: `${where}: ${c.text.slice(0, 1000)}` })
  let replied = false
  try {
    await privateReply(network, { pageId: page.page_id, igId: page.instagram_id }, decrypt(page.token_encrypted), c.id, s.comment_reply?.trim() || DEFAULT_COMMENT_REPLY)
    replied = true
  } catch (err) {
    console.warn('[social] private reply failed', err instanceof Error ? err.message : err)
  }
  await db.from('social_comments').update({ lead_id: leadId, replied }).eq('comment_id', c.id)
  return 'lead'
}

/** LinkedIn tokens last 60 days: renew with the refresh token, else warn a week ahead. */
export async function refreshLinkedinTokens(db: Db, now = new Date()): Promise<number> {
  const soon = new Date(now.getTime() + 7 * 864e5).toISOString()
  const { data } = await db
    .from('social_linkedin')
    .select('account_id, client_id, client_secret_encrypted, refresh_encrypted, token_expires_at, last_error')
    .eq('status', 'connected')
    .lte('token_expires_at', soon)
    .limit(100)
  let n = 0
  for (const row of data ?? []) {
    const expired = !!row.token_expires_at && new Date(row.token_expires_at as string) <= now
    try {
      const app = appFor('linkedin', row.client_id as string | null, row.client_secret_encrypted as string | null)
      if (!row.refresh_encrypted || !app) throw new Error('LinkedIn sign-in ends soon')
      const t = await refreshLinkedinToken(app.id, app.secret, decrypt(row.refresh_encrypted as string))
      await db
        .from('social_linkedin')
        .update({ token_encrypted: encrypt(t.token), ...(t.refresh ? { refresh_encrypted: encrypt(t.refresh) } : {}), token_expires_at: t.expiresAt, last_error: null, updated_at: now.toISOString() })
        .eq('account_id', row.account_id)
      n++
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : 'Refresh failed'
      if (row.last_error === msg && !expired) continue // already warned
      await db.from('social_linkedin').update({ last_error: msg, ...(expired ? { status: 'error' } : {}), updated_at: now.toISOString() }).eq('account_id', row.account_id)
      await alertOwner({
        accountId: row.account_id as string,
        kind: 'system',
        priority: expired ? 'high' : 'default',
        title: expired ? 'LinkedIn disconnected' : 'Reconnect LinkedIn this week',
        message: 'LinkedIn sign-ins last 60 days. Click Reconnect in Social → Settings → LinkedIn.',
        click: '/social',
      })
    }
  }
  return n
}

/** Pinterest access tokens last 30 days: renew 5 days ahead with the refresh token. */
export async function refreshPinterestTokens(db: Db, now = new Date()): Promise<number> {
  const soon = new Date(now.getTime() + 5 * 864e5).toISOString()
  const { data } = await db
    .from('social_pinterest')
    .select('account_id, app_id, app_secret_encrypted, refresh_encrypted, token_expires_at, last_error')
    .eq('status', 'connected')
    .lte('token_expires_at', soon)
    .limit(100)
  let n = 0
  for (const row of data ?? []) {
    const expired = !!row.token_expires_at && new Date(row.token_expires_at as string) <= now
    try {
      const app = appFor('pinterest', row.app_id as string | null, row.app_secret_encrypted as string | null)
      if (!row.refresh_encrypted || !app) throw new Error('Pinterest sign-in ends soon')
      const t = await refreshPinterestToken(app.id, app.secret, decrypt(row.refresh_encrypted as string))
      await db
        .from('social_pinterest')
        .update({
          token_encrypted: encrypt(t.token),
          ...(t.refresh ? { refresh_encrypted: encrypt(t.refresh), refresh_expires_at: t.refreshExpiresAt } : {}),
          token_expires_at: t.expiresAt,
          last_error: null,
          updated_at: now.toISOString(),
        })
        .eq('account_id', row.account_id)
      n++
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : 'Refresh failed'
      if (row.last_error === msg && !expired) continue
      await db.from('social_pinterest').update({ last_error: msg, ...(expired ? { status: 'error' } : {}), updated_at: now.toISOString() }).eq('account_id', row.account_id)
      await alertOwner({ accountId: row.account_id as string, kind: 'system', priority: expired ? 'high' : 'default', title: 'Reconnect Pinterest', message: 'Click Reconnect in Social → Settings → Pinterest.', click: '/social' })
    }
  }
  return n
}

/**
 * TikTok settings for one post. Direct posts need the person's own choices
 * (audience, interactions, disclosure) made when writing it; anything else,
 * including automatic daily posts, goes to the TikTok inbox.
 */
export function tiktokOptions(post: Pick<SocialPost, 'source' | 'options'>, accountMode: TiktokMode) {
  const c = post.options?.tiktok
  const mode: TiktokMode = post.source === 'manual' && (c?.mode ?? accountMode) === 'direct' && c?.privacy ? 'direct' : 'inbox'
  return {
    mode,
    privacy: c?.privacy ?? null,
    allowComment: !!c?.allow_comment,
    allowDuet: !!c?.allow_duet,
    allowStitch: !!c?.allow_stitch,
    brandOrganic: !!c?.brand_organic,
    brandContent: !!c?.brand_content,
  }
}

/** A fresh TikTok token for posting (TikTok tokens last only 24 hours). */
export async function tiktokFor(db: Db, accountId: string, now = new Date()): Promise<{ token: string; mode: TiktokMode; privacy: string | null } | null> {
  const { data: row } = await db
    .from('social_tiktok')
    .select('client_key, client_secret_encrypted, token_encrypted, refresh_encrypted, token_expires_at, post_mode, privacy_level, status')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!row?.token_encrypted || row.status !== 'connected') return null
  const mode = (row.post_mode === 'direct' ? 'direct' : 'inbox') as TiktokMode
  const privacy = (row.privacy_level as string | null) ?? null
  if (row.token_expires_at && new Date(row.token_expires_at as string).getTime() > now.getTime() + 30 * 60_000) {
    return { token: decrypt(row.token_encrypted as string), mode, privacy }
  }
  const app = appFor('tiktok', row.client_key as string | null, row.client_secret_encrypted as string | null)
  if (!app || !row.refresh_encrypted) throw new Error('TikTok sign-in ended — click Reconnect in Social → Settings')
  const t = await refreshTiktokToken(app.id, app.secret, decrypt(row.refresh_encrypted as string))
  await db
    .from('social_tiktok')
    .update({
      token_encrypted: encrypt(t.token),
      ...(t.refresh ? { refresh_encrypted: encrypt(t.refresh), refresh_expires_at: t.refreshExpiresAt } : {}),
      token_expires_at: t.expiresAt,
      last_error: null,
      updated_at: now.toISOString(),
    })
    .eq('account_id', accountId)
  return { token: t.token, mode, privacy }
}

/** Keeps TikTok sign-ins alive: refresh tokens last a year but only if used, so renew any token that has run out. */
export async function refreshTiktokTokens(db: Db, now = new Date()): Promise<number> {
  const { data } = await db
    .from('social_tiktok')
    .select('account_id, last_error, refresh_expires_at')
    .eq('status', 'connected')
    .lte('token_expires_at', new Date(now.getTime() + 30 * 60_000).toISOString())
    .limit(100)
  let n = 0
  for (const row of data ?? []) {
    try {
      if (await tiktokFor(db, row.account_id as string, now)) n++
    } catch (err) {
      const msg = err instanceof Error ? err.message.slice(0, 300) : 'Refresh failed'
      const expired = !!row.refresh_expires_at && new Date(row.refresh_expires_at as string) <= now
      if (row.last_error === msg && !expired) continue
      await db.from('social_tiktok').update({ last_error: msg, ...(expired ? { status: 'error' } : {}), updated_at: now.toISOString() }).eq('account_id', row.account_id)
      await alertOwner({ accountId: row.account_id as string, kind: 'system', priority: expired ? 'high' : 'default', title: 'Reconnect TikTok', message: 'Click Reconnect in Social → Settings → TikTok.', click: '/social' })
    }
  }
  return n
}

/**
 * The Google OAuth client YouTube uses: the business's own YouTube key,
 * else the key saved for Google Business (same Cloud project), else the
 * server's shared Google app.
 */
export async function youtubeApp(db: Db, accountId: string, own?: { client_id?: string | null; client_secret_encrypted?: string | null } | null) {
  const mine = appFor('youtube', own?.client_id ?? null, own?.client_secret_encrypted ?? null)
  if (mine && !mine.shared) return mine
  const { data: g } = await db.from('social_google').select('client_id, client_secret_encrypted').eq('account_id', accountId).maybeSingle()
  return appFor('google', (g?.client_id as string | null) ?? null, (g?.client_secret_encrypted as string | null) ?? null) ?? mine
}

/** A fresh YouTube access token (Google tokens last an hour; the refresh token is kept). */
export async function youtubeFor(db: Db, accountId: string): Promise<{ token: string; privacy: YtPrivacy } | null> {
  const { data: row } = await db
    .from('social_youtube')
    .select('client_id, client_secret_encrypted, refresh_encrypted, privacy, status')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!row?.refresh_encrypted || row.status !== 'connected') return null
  const app = await youtubeApp(db, accountId, row as { client_id: string | null; client_secret_encrypted: string | null })
  if (!app) throw new Error('No Google login key saved — see Social → Settings → YouTube')
  const token = await googleAccessToken(app.id, app.secret, decrypt(row.refresh_encrypted as string))
  return { token, privacy: ((row.privacy as YtPrivacy) ?? 'public') }
}

/** A fresh Google Business token plus the chosen location, or a reason it can't be used. */
export async function googleFor(db: Db, accountId: string): Promise<{ token: string; account: string; location: string; title: string | null }> {
  const { data: g } = await db
    .from('social_google')
    .select('client_id, client_secret_encrypted, refresh_encrypted, gbp_account, location_name, location_title, status')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!g?.refresh_encrypted || g.status !== 'connected') throw new Error('Connect Google Business first (Social → Settings)')
  if (!g.location_name || !g.gbp_account) throw new Error('No business location yet — Google has to approve Business Profile API access first, then pick the location in Social → Settings')
  const app = appFor('google', g.client_id as string | null, g.client_secret_encrypted as string | null)
  if (!app) throw new Error('No Google login key saved — see Social → Settings → Google Business')
  const token = await googleAccessToken(app.id, app.secret, decrypt(g.refresh_encrypted as string))
  return { token, account: g.gbp_account as string, location: g.location_name as string, title: (g.location_title as string | null) ?? null }
}

/** An AI draft reply to a Google review: thanks, addresses what they said, no made-up facts. */
export async function writeReviewReply(db: Db, accountId: string, review: { reviewer: string; stars: number; comment: string }): Promise<string> {
  const config = await loadAiConfig(db, accountId, { requireActive: false })
  if (!config) throw new Error('Set up AI in Settings → AI first')
  const { data: acct } = await db.from('accounts').select('name').eq('id', accountId).maybeSingle()
  const s = await loadSettings(db, accountId)
  const system = [
    `You reply to Google reviews for ${acct?.name ?? 'a business'} as the owner.`,
    'Write ONE short, warm, professional reply (2–4 sentences). Thank them by first name if given. Respond to what they actually said.',
    'For 1–3 stars: apologise without arguing, and invite them to contact the business directly to put it right. Never promise refunds or facts you were not given.',
    'No hashtags, no emojis beyond one at most, no phone numbers or links unless they appear in the brand voice. Reply with the text only.',
    s.brand_voice ? `Brand voice: ${s.brand_voice}` : '',
  ].filter(Boolean).join('\n')
  const ask = `Reviewer: ${review.reviewer}\nStars: ${review.stars}/5\nReview: ${review.comment.slice(0, 2000) || '(no text, rating only)'}`
  const r = await generateReply({ config, systemPrompt: system, messages: [{ role: 'user', content: ask }] })
  return r.text.trim().replace(/^["“]|["”]$/g, '').slice(0, 4000)
}
