// ============================================================
// Instagram and Facebook DMs + Facebook/Instagram Lead Ads → leads.
//
// The owner pastes a Page access token for their Facebook Page (with
// the Instagram account linked to it). We subscribe the Page to our
// Meta app for `messages` and `leadgen`, then the Meta webhook
// (/api/meta/webhook) turns:
//   • a new DM on Instagram or Messenger into a lead (one per person),
//   • a Lead Ads form submission into a hot lead, and sends the
//     WhatsApp instant reply when the form had a phone number.
// DMs also land in the shared inbox (lib/social/dm-inbox) and are answered there.
// ============================================================

import crypto from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { decrypt, encrypt } from '@/lib/whatsapp/encryption'
import { countryFromPhone } from './index'
import { logActivity } from './workflow'
import { cleanEmail, cleanPhone, sendFirstReply, type CaptureSettings } from './capture'
import { alertOwner } from '@/lib/sales/owner-alert'
import { handleComment } from '@/lib/social/service'
import { routeDmToInbox, type DmAttachment } from '@/lib/social/dm-inbox'

type Db = SupabaseClient
const GRAPH = 'https://graph.facebook.com/v21.0'

async function graph<T>(path: string, token: string, init?: { method?: string; params?: Record<string, string> }): Promise<T> {
  const url = new URL(`${GRAPH}/${path.replace(/^\//, '')}`)
  for (const [k, v] of Object.entries(init?.params ?? {})) url.searchParams.set(k, v)
  url.searchParams.set('access_token', token)
  const res = await fetch(url, { method: init?.method ?? 'GET', signal: AbortSignal.timeout(15000) })
  const j = (await res.json().catch(() => ({}))) as T & { error?: { message?: string } }
  if (!res.ok || j.error) throw new Error(j.error?.message ?? `Meta returned ${res.status}`)
  return j
}

export interface SocialPage {
  id: string
  account_id: string
  page_id: string
  page_name: string | null
  instagram_id: string | null
  instagram_username: string | null
  token_encrypted: string
  messages_on: boolean
  lead_ads_on: boolean
}

/** Check a pasted Page token, subscribe the Page to our app and save it. */
type PageNode = { id: string; name?: string; category?: string; access_token?: string; instagram_business_account?: { id: string; username?: string } }
const PAGE_FIELDS = 'id,name,category,instagram_business_account{id,username}'

/** Swap a short-lived user token for a 60-day one (needs this server's Meta app). */
async function longLivedUserToken(token: string): Promise<string> {
  const appId = process.env.META_APP_ID?.trim()
  const secrets = (process.env.META_APP_SECRET ?? '').split(',').map((x) => x.trim()).filter(Boolean)
  if (!appId) return token
  for (const secret of secrets) {
    try {
      const r = await graph<{ access_token?: string }>('oauth/access_token', token, {
        params: { grant_type: 'fb_exchange_token', client_id: appId, client_secret: secret, fb_exchange_token: token },
      })
      if (r.access_token) return r.access_token
    } catch {
      /* try the next secret, else keep the token as it is */
    }
  }
  return token
}

/**
 * Accepts a Page token, or a user token from the Graph API Explorer: then
 * it is made long-lived and swapped for the Page's own token (a Page token
 * from a long-lived user token does not expire).
 */
async function resolvePageToken(rawToken: string): Promise<{ token: string; me: PageNode }> {
  try {
    const me = await graph<PageNode>('me', rawToken, { params: { fields: PAGE_FIELDS } })
    if (me.category) return { token: rawToken, me }
  } catch (err) {
    if (!/nonexisting field|category/i.test(err instanceof Error ? err.message : '')) throw err
  }
  const userToken = await longLivedUserToken(rawToken)
  const pages = await graph<{ data: PageNode[] }>('me/accounts', userToken, { params: { fields: `${PAGE_FIELDS},access_token`, limit: '50' } })
  const list = (pages.data ?? []).filter((p) => p.access_token)
  if (!list.length) throw new Error('This token cannot see any Facebook Page. When generating it, select your Page and allow pages_show_list')
  const page = list.find((p) => p.instagram_business_account) ?? list[0]
  const { access_token, ...me } = page
  return { token: access_token!, me }
}

export async function connectSocialPage(db: Db, accountId: string, rawToken: string): Promise<{ pageName: string; instagram: string | null }> {
  const raw = rawToken.trim().replace(/\s+/g, '')
  if (raw.length < 30) throw new Error('That does not look like an access token')
  const { token, me } = await resolvePageToken(raw)
  return savePage(db, accountId, token, me)
}

/** Subscribe a Page to our app's webhooks and save it with its own token. */
async function savePage(db: Db, accountId: string, token: string, me: PageNode): Promise<{ pageName: string; instagram: string | null }> {
  try {
    await graph(`${me.id}/subscribed_apps`, token, { method: 'POST', params: { subscribed_fields: 'messages,leadgen,feed' } })
  } catch (err) {
    // Posting still works; DMs, comments and Lead Ads need pages_manage_metadata.
    console.warn('[social] could not subscribe the Page to webhooks', err instanceof Error ? err.message : err)
  }
  const ig = me.instagram_business_account ?? null
  const { data: other } = await db.from('social_pages').select('account_id').eq('page_id', me.id).maybeSingle()
  if (other && other.account_id !== accountId) throw new Error('This Page is already connected to another OrchidBird account')
  const { error } = await db.from('social_pages').upsert(
    {
      account_id: accountId,
      page_id: me.id,
      page_name: me.name ?? null,
      instagram_id: ig?.id ?? null,
      instagram_username: ig?.username ?? null,
      token_encrypted: encrypt(token),
      status: 'ok',
      last_error: null,
    },
    { onConflict: 'page_id' },
  )
  if (error) throw new Error(error.message)
  return { pageName: me.name ?? me.id, instagram: ig?.username ?? null }
}

/**
 * One-click connect: a user token from Facebook Login for Business (already
 * long-lived) → every Page the person picked in Meta's popup, each with its
 * own Page token and linked Instagram account.
 */
export async function connectPagesWithUserToken(
  db: Db,
  accountId: string,
  userToken: string,
): Promise<{ connected: { pageName: string; instagram: string | null }[]; skipped: string[] }> {
  const pages = await graph<{ data: PageNode[] }>('me/accounts', userToken, { params: { fields: `${PAGE_FIELDS},access_token`, limit: '100' } })
  const list = (pages.data ?? []).filter((p) => p.access_token)
  if (!list.length) throw new Error('No Facebook Page was shared. Click Connect again and tick your Page (and its Instagram account).')
  const connected: { pageName: string; instagram: string | null }[] = []
  const skipped: string[] = []
  for (const page of list) {
    const { access_token, ...me } = page
    try {
      connected.push(await savePage(db, accountId, access_token!, me))
    } catch (err) {
      skipped.push(`${me.name ?? me.id}: ${err instanceof Error ? err.message : 'could not connect'}`)
    }
  }
  if (!connected.length) throw new Error(skipped.join('; '))
  return { connected, skipped }
}

/** Where the owner replies to a DM: the Business Suite inbox for that Page. */
export function replyLink(pageId: string): string {
  return `https://business.facebook.com/latest/inbox/all?asset_id=${encodeURIComponent(pageId)}`
}

/** Turn Lead Ads `field_data` into a lead. Unknown questions go into the notes. */
export function parseLeadFields(fields: { name: string; values?: string[] }[]): {
  name: string
  phone: string | null
  email: string | null
  company: string | null
  country: string | null
  extra: string[]
} {
  const get = (...keys: string[]) => {
    for (const k of keys) {
      const f = fields.find((x) => x.name.toLowerCase() === k)
      const v = f?.values?.[0]?.trim()
      if (v) return v
    }
    return null
  }
  const known = new Set(['full_name', 'first_name', 'last_name', 'email', 'phone_number', 'phone', 'company_name', 'country', 'city'])
  const first = get('first_name')
  const last = get('last_name')
  const name = get('full_name') ?? ([first, last].filter(Boolean).join(' ') || 'Lead Ads buyer')
  const city = get('city')
  return {
    name: name.slice(0, 120),
    phone: cleanPhone(get('phone_number', 'phone')),
    email: cleanEmail(get('email')),
    company: get('company_name'),
    country: get('country'),
    extra: [
      ...(city ? [`City: ${city}`] : []),
      ...fields
        .filter((f) => !known.has(f.name.toLowerCase()) && f.values?.length)
        .map((f) => `${f.name.replace(/_/g, ' ')}: ${f.values!.join(', ')}`),
    ],
  }
}

async function captureSettings(db: Db, accountId: string): Promise<CaptureSettings> {
  const { data } = await db
    .from('lead_capture')
    .select('reply_enabled, reply_template, reply_language, quote_currency')
    .eq('account_id', accountId)
    .maybeSingle()
  return {
    account_id: accountId,
    reply_enabled: Boolean(data?.reply_enabled),
    reply_template: (data?.reply_template as string | null) ?? null,
    reply_language: (data?.reply_language as string | null) ?? null,
    quote_currency: (data?.quote_currency as string | null) ?? 'USD',
  }
}

/** A Lead Ads form came in: fetch it with the Page token and save a hot lead. */
async function handleLeadgen(db: Db, page: SocialPage, leadgenId: string, formId?: string): Promise<void> {
  const externalId = `leadgen:${leadgenId}`
  const { data: seen } = await db.from('leads').select('id').eq('account_id', page.account_id).eq('external_id', externalId).maybeSingle()
  if (seen) return
  const token = decrypt(page.token_encrypted)
  const lead = await graph<{ field_data?: { name: string; values?: string[] }[]; ad_name?: string; form_id?: string; platform?: string }>(
    leadgenId,
    token,
    { params: { fields: 'field_data,ad_name,form_id,platform' } },
  )
  const f = parseLeadFields(lead.field_data ?? [])
  const where = lead.platform === 'ig' ? 'Instagram Lead Ad' : 'Facebook Lead Ad'
  const detail = lead.ad_name ? `${where}: ${lead.ad_name}`.slice(0, 120) : where
  const { data, error } = await db
    .from('leads')
    .insert({
      account_id: page.account_id,
      name: f.name,
      phone: f.phone,
      email: f.email,
      company: f.company,
      country: f.country || countryFromPhone(f.phone),
      source: 'ads',
      source_detail: detail,
      external_id: externalId,
      status: 'new',
      score: 'hot',
      notes: f.extra.join('\n') || null,
      request: { kind: 'lead_ad', form_id: lead.form_id ?? formId ?? null, page_id: page.page_id },
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return
    throw new Error(error.message)
  }
  const leadId = data.id as string
  await logActivity(db as never, { accountId: page.account_id, leadId, kind: 'created', body: `From ${detail}` })
  await alertOwner({
    accountId: page.account_id,
    kind: 'lead',
    priority: 'high',
    title: `New ${where.toLowerCase()} lead: ${f.name}`,
    message: [f.extra.slice(0, 3).join(' · '), [f.country, f.phone ?? f.email].filter(Boolean).join(' · ')].filter(Boolean).join('\n'),
    click: `/leads/${leadId}`,
  })
  await sendFirstReply(db, await captureSettings(db, page.account_id), { leadId, name: f.name, phone: f.phone })
}

/** A DM on Instagram or Messenger: one lead per person, later messages are logged on it. */
async function handleDm(db: Db, page: SocialPage, channel: 'instagram' | 'facebook', senderId: string, text: string): Promise<void> {
  const externalId = `${channel === 'instagram' ? 'ig' : 'fb'}:${senderId}`
  const body = text.trim().slice(0, 1000) || '(photo or attachment)'
  const { data: existing } = await db
    .from('leads')
    .select('id, status')
    .eq('account_id', page.account_id)
    .eq('external_id', externalId)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()
  const now = new Date().toISOString()
  if (existing && existing.status !== 'won' && existing.status !== 'lost') {
    await db.from('leads').update({ last_reply_at: now }).eq('id', existing.id)
    await logActivity(db as never, { accountId: page.account_id, leadId: existing.id as string, kind: 'reply', body: `${channel === 'instagram' ? 'Instagram' : 'Messenger'}: ${body}` })
    return
  }
  let name = channel === 'instagram' ? 'Instagram buyer' : 'Messenger buyer'
  try {
    const token = decrypt(page.token_encrypted)
    const p = await graph<{ name?: string; username?: string; first_name?: string; last_name?: string }>(senderId, token, {
      params: { fields: channel === 'instagram' ? 'name,username' : 'first_name,last_name' },
    })
    name = p.name || (p.username ? `@${p.username}` : '') || [p.first_name, p.last_name].filter(Boolean).join(' ') || name
  } catch {
    // Profile lookups need extra permissions; the generic name is fine.
  }
  const where = channel === 'instagram' ? 'Instagram DM' : 'Messenger DM'
  const { data, error } = await db
    .from('leads')
    .insert({
      account_id: page.account_id,
      name: name.slice(0, 120),
      source: channel,
      source_detail: where,
      external_id: externalId,
      status: 'new',
      score: 'warm',
      interest: body.slice(0, 500),
      notes: `Reply from the OrchidBird inbox, or in Meta Business Suite: ${replyLink(page.page_id)}`,
      last_reply_at: now,
    })
    .select('id')
    .single()
  if (error) {
    if (error.code === '23505') return
    throw new Error(error.message)
  }
  const leadId = data.id as string
  await logActivity(db as never, { accountId: page.account_id, leadId, kind: 'created', body: `${where}: ${body}` })
  await alertOwner({
    accountId: page.account_id,
    kind: 'buyer',
    priority: 'high',
    title: `New ${where} from ${name}`,
    message: body.slice(0, 200),
    click: `/leads/${leadId}`,
  })
}

interface MetaEntry {
  id: string
  messaging?: { sender?: { id?: string }; recipient?: { id?: string }; timestamp?: number; message?: { mid?: string; text?: string; is_echo?: boolean; attachments?: DmAttachment[] } }[]
  changes?: {
    field?: string
    value?: {
      leadgen_id?: string
      page_id?: string
      form_id?: string
      // feed (Facebook comment) / comments (Instagram)
      item?: string
      verb?: string
      comment_id?: string
      message?: string
      id?: string
      text?: string
      from?: { id?: string; name?: string; username?: string }
    }
  }[]
}

/** Handle one verified webhook body for object `page` or `instagram`. */
export async function handleSocialWebhook(db: Db, body: { object?: string; entry?: MetaEntry[] }): Promise<number> {
  if (body.object !== 'page' && body.object !== 'instagram') return 0
  const ig = body.object === 'instagram'
  let handled = 0
  for (const entry of body.entry ?? []) {
    const { data: page } = await db
      .from('social_pages')
      .select('id, account_id, page_id, page_name, instagram_id, instagram_username, token_encrypted, messages_on, lead_ads_on')
      .eq(ig ? 'instagram_id' : 'page_id', entry.id)
      .maybeSingle()
    if (!page) continue
    const p = page as SocialPage
    try {
      for (const m of entry.messaging ?? []) {
        const sender = m.sender?.id
        if (!p.messages_on || !sender || !m.message) continue
        const echo = !!m.message.is_echo || sender === entry.id
        const buyerId = echo ? m.recipient?.id : sender
        if (!buyerId || buyerId === entry.id) continue
        // Every DM, and the Page's own replies, into the shared inbox.
        await routeDmToInbox(db, p, ig ? 'instagram' : 'facebook', {
          buyerId,
          fromBuyer: !echo,
          mid: m.message.mid,
          text: m.message.text,
          attachments: m.message.attachments,
          at: m.timestamp,
        }).catch((err) => console.warn('[social] inbox routing failed', err instanceof Error ? err.message : err))
        if (echo) continue
        await handleDm(db, p, ig ? 'instagram' : 'facebook', sender, m.message.text ?? '')
        handled++
      }
      for (const c of entry.changes ?? []) {
        const v = c.value
        if (c.field === 'feed' && v?.item === 'comment' && v.verb === 'add' && v.comment_id) {
          if ((await handleComment(db, p, 'facebook', { id: v.comment_id, text: v.message ?? '', fromId: v.from?.id, fromName: v.from?.name })) === 'lead') handled++
          continue
        }
        if (c.field === 'comments' && ig && v?.id) {
          if ((await handleComment(db, p, 'instagram', { id: v.id, text: v.text ?? '', fromId: v.from?.id, fromName: v.from?.username })) === 'lead') handled++
          continue
        }
        if (c.field !== 'leadgen' || !p.lead_ads_on || !c.value?.leadgen_id) continue
        await handleLeadgen(db, p, c.value.leadgen_id, c.value.form_id)
        handled++
      }
      await db.from('social_pages').update({ status: 'ok', last_error: null }).eq('id', p.id).neq('status', 'ok')
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err)
      console.warn('[social] webhook entry failed', msg)
      await db.from('social_pages').update({ status: 'error', last_error: msg.slice(0, 300) }).eq('id', p.id)
    }
  }
  return handled
}

/**
 * The verify token Meta asks for when the webhook is added to the app.
 * Set META_SOCIAL_VERIFY_TOKEN to choose one; otherwise it is derived
 * from the app secret so nobody has to make one up.
 */
export function socialVerifyToken(): string | null {
  if (process.env.META_SOCIAL_VERIFY_TOKEN) return process.env.META_SOCIAL_VERIFY_TOKEN
  const secret = (process.env.META_APP_SECRET ?? '').split(',')[0]?.trim()
  if (!secret) return null
  return 'sellora-' + crypto.createHmac('sha256', secret).update('sellora-social-webhook').digest('hex').slice(0, 24)
}

export function socialWebhookUrl(): string {
  return `${(process.env.NEXT_PUBLIC_SITE_URL || 'https://orchidbird.com').replace(/\/$/, '')}/api/meta/webhook`
}
