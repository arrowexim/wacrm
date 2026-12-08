import type { SupabaseClient } from '@supabase/supabase-js'
import { renderEmail } from './render'
import { sesSend, SesSendError, toSesConfig, type SenderRow, type SesConfig } from './ses'

export interface Audience {
  tag_ids: string[]
  statuses: string[]
  include_unchecked: boolean
}

export const EMAIL_STATUSES = ['valid', 'catch_all', 'risky', 'unknown'] as const

export function cleanAudience(v: unknown): Audience {
  const o = (v && typeof v === 'object' ? v : {}) as Record<string, unknown>
  const tagIds = Array.isArray(o.tag_ids) ? o.tag_ids.filter((x): x is string => typeof x === 'string' && /^[0-9a-f-]{36}$/i.test(x)) : []
  const statuses = Array.isArray(o.statuses)
    ? o.statuses.filter((x): x is string => typeof x === 'string' && (EMAIL_STATUSES as readonly string[]).includes(x))
    : ['valid']
  return { tag_ids: [...new Set(tagIds)].slice(0, 50), statuses: [...new Set(statuses)], include_unchecked: o.include_unchecked === true }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export interface AudienceContact {
  contact_id: string
  email: string
  name: string | null
  company: string | null
}

/**
 * Contacts a campaign would go to: they have an email, match the tag
 * filter (any of the tags) and the verification filter, aren't suppressed,
 * and each address appears once.
 */
export async function resolveAudience(db: SupabaseClient, accountId: string, a: Audience): Promise<AudienceContact[]> {
  if (!a.statuses.length && !a.include_unchecked) return []

  let tagContacts: Set<string> | null = null
  if (a.tag_ids.length) {
    tagContacts = new Set()
    for (let from = 0; ; from += 1000) {
      const { data, error } = await db.from('contact_tags').select('contact_id').in('tag_id', a.tag_ids).range(from, from + 999)
      if (error) throw new Error(error.message)
      for (const r of data ?? []) tagContacts.add(r.contact_id as string)
      if (!data || data.length < 1000) break
    }
    if (!tagContacts.size) return []
  }

  const suppressed = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db.from('email_suppressions').select('email').eq('account_id', accountId).range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const r of data ?? []) suppressed.add((r.email as string).toLowerCase())
    if (!data || data.length < 1000) break
  }

  const ors: string[] = []
  if (a.statuses.length) ors.push(`email_status.in.(${a.statuses.join(',')})`)
  if (a.include_unchecked) ors.push('email_status.is.null')

  const out: AudienceContact[] = []
  const seen = new Set<string>()
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from('contacts')
      .select('id, email, name, company')
      .eq('account_id', accountId)
      .not('email', 'is', null)
      .neq('email', '')
      .or(ors.join(','))
      .order('id')
      .range(from, from + 999)
    if (error) throw new Error(error.message)
    for (const c of data ?? []) {
      const email = String(c.email).trim().toLowerCase()
      if (!EMAIL_RE.test(email) || seen.has(email) || suppressed.has(email)) continue
      if (tagContacts && !tagContacts.has(c.id as string)) continue
      seen.add(email)
      out.push({ contact_id: c.id as string, email, name: (c.name as string) ?? null, company: (c.company as string) ?? null })
    }
    if (!data || data.length < 1000) break
  }
  return out
}

export async function loadSender(db: SupabaseClient, accountId: string): Promise<SesConfig | null> {
  const { data } = await db
    .from('email_sender_configs')
    .select('region, access_key_id, secret_key, from_email, from_name, reply_to, footer_address, configuration_set, max_per_second, is_active')
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data || !(data as SenderRow).is_active) return null
  return toSesConfig(data as SenderRow)
}

/** Snapshot the audience into the send queue (first start only) and mark the campaign sending. */
export async function startCampaign(db: SupabaseClient, accountId: string, campaignId: string): Promise<{ queued: number }> {
  const { data: c, error } = await db
    .from('email_campaigns')
    .select('id, status, audience, subject, html')
    .eq('id', campaignId)
    .eq('account_id', accountId)
    .maybeSingle()
  if (error || !c) throw new Error('Campaign not found')
  if (c.status === 'sent' || c.status === 'cancelled') throw new Error('This campaign is finished')
  if (!String(c.subject).trim() || !String(c.html).trim()) throw new Error('Add a subject and the email content first')

  const { count: existing } = await db
    .from('email_campaign_recipients')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)

  let queued = existing ?? 0
  if (!existing) {
    const people = await resolveAudience(db, accountId, cleanAudience(c.audience))
    if (!people.length) throw new Error('No contacts match this audience')
    for (let i = 0; i < people.length; i += 500) {
      const part = people.slice(i, i + 500).map((p) => ({
        campaign_id: campaignId,
        account_id: accountId,
        contact_id: p.contact_id,
        email: p.email,
        name: p.name,
        company: p.company,
      }))
      const { error: insErr } = await db.from('email_campaign_recipients').upsert(part, { onConflict: 'campaign_id,email', ignoreDuplicates: true })
      if (insErr) throw new Error(insErr.message)
    }
    queued = people.length
  }
  await db
    .from('email_campaigns')
    .update({ status: 'sending', started_at: new Date().toISOString(), last_error: null })
    .eq('id', campaignId)
  await db.rpc('refresh_email_campaign_counts', { p_campaign: campaignId })
  return { queued }
}

export interface BatchResult {
  sent: number
  failed: number
  skipped: number
  remaining: number
  done: boolean
  stopped: string | null
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/**
 * Sends queued emails for one campaign until the time budget runs out or
 * the queue is empty. Paced to the sender's max-per-second. Safe to run
 * from several places at once (rows are claimed atomically).
 */
export async function runCampaignBatch(
  db: SupabaseClient,
  campaignId: string,
  budgetMs: number,
): Promise<BatchResult> {
  const res: BatchResult = { sent: 0, failed: 0, skipped: 0, remaining: 0, done: false, stopped: null }
  const { data: c } = await db
    .from('email_campaigns')
    .select('id, account_id, status, subject, preheader, html, track_opens, track_clicks')
    .eq('id', campaignId)
    .maybeSingle()
  if (!c || c.status !== 'sending') {
    res.stopped = c ? `Campaign is ${c.status}` : 'Campaign not found'
    return res
  }
  const cfg = await loadSender(db, c.account_id as string)
  if (!cfg) {
    res.stopped = 'Email sending is not set up (Settings → Email sending)'
    await db.from('email_campaigns').update({ status: 'paused', last_error: res.stopped }).eq('id', campaignId)
    return res
  }

  const started = Date.now()
  const perSecond = Math.max(1, cfg.maxPerSecond)
  const gap = 1000 / perSecond
  outer: while (Date.now() - started < budgetMs && !res.stopped) {
    const { data: rows, error } = await db.rpc('claim_email_recipients', { p_campaign: campaignId, n: Math.min(50, perSecond * 5) })
    if (error) throw new Error(error.message)
    const batch = (rows ?? []) as { id: string; email: string; name: string | null; company: string | null }[]
    if (!batch.length) break

    // Someone may have unsubscribed or bounced since the campaign started.
    const { data: sup } = await db
      .from('email_suppressions')
      .select('email')
      .eq('account_id', c.account_id)
      .in('email', batch.map((b) => b.email))
    const blocked = new Set((sup ?? []).map((s) => (s.email as string).toLowerCase()))

    for (let i = 0; i < batch.length; i++) {
      const r = batch[i]
      if (Date.now() - started >= budgetMs || res.stopped) {
        // Hand the rest back to the queue.
        await db.from('email_campaign_recipients').update({ status: 'queued', claimed_at: null }).in('id', batch.slice(i).map((x) => x.id))
        break outer
      }
      if (blocked.has(r.email.toLowerCase())) {
        await db.from('email_campaign_recipients').update({ status: 'skipped', error: 'suppressed' }).eq('id', r.id)
        res.skipped++
        continue
      }
      const t0 = Date.now()
      const msg = renderEmail({
        subject: c.subject as string,
        preheader: (c.preheader as string) ?? '',
        html: c.html as string,
        fromName: cfg.fromName,
        footerAddress: cfg.footerAddress,
        recipientId: r.id,
        fields: { name: r.name, company: r.company, email: r.email },
        trackOpens: c.track_opens !== false,
        trackClicks: c.track_clicks !== false,
      })
      try {
        const id = await sesSend(cfg, {
          to: r.email,
          subject: msg.subject,
          html: msg.html,
          text: msg.text,
          unsubscribeUrl: msg.unsubscribeUrl,
          tags: { campaign: campaignId },
        })
        await db
          .from('email_campaign_recipients')
          .update({ status: 'sent', message_id: id, sent_at: new Date().toISOString(), error: null })
          .eq('id', r.id)
        res.sent++
      } catch (err) {
        const e = err instanceof SesSendError ? err : new SesSendError((err as Error).message, false, false)
        if (e.retryable || e.fatal) {
          await db.from('email_campaign_recipients').update({ status: 'queued', claimed_at: null }).eq('id', r.id)
          if (e.fatal || /quota/i.test(e.message)) {
            res.stopped = e.message
            await db
              .from('email_campaigns')
              .update(/quota/i.test(e.message) ? { last_error: e.message } : { status: 'paused', last_error: e.message })
              .eq('id', campaignId)
          } else {
            await sleep(1000)
          }
        } else {
          await db.from('email_campaign_recipients').update({ status: 'failed', error: e.message.slice(0, 300) }).eq('id', r.id)
          res.failed++
        }
      }
      const wait = gap - (Date.now() - t0)
      if (wait > 0) await sleep(wait)
    }
  }

  const { count } = await db
    .from('email_campaign_recipients')
    .select('id', { count: 'exact', head: true })
    .eq('campaign_id', campaignId)
    .in('status', ['queued', 'sending'])
  res.remaining = count ?? 0
  if (!res.remaining && !res.stopped) {
    res.done = true
    await db
      .from('email_campaigns')
      .update({ status: 'sent', finished_at: new Date().toISOString() })
      .eq('id', campaignId)
      .eq('status', 'sending')
  }
  await db.rpc('refresh_email_campaign_counts', { p_campaign: campaignId })
  return res
}

/** Add an address to the account's do-not-email list. */
export async function suppress(
  db: SupabaseClient,
  accountId: string,
  email: string,
  reason: 'unsubscribe' | 'bounce' | 'complaint' | 'manual',
  campaignId: string | null,
) {
  await db
    .from('email_suppressions')
    .upsert({ account_id: accountId, email: email.trim().toLowerCase(), reason, campaign_id: campaignId }, { onConflict: 'account_id,email', ignoreDuplicates: true })
}
