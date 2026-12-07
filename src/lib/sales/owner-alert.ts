// ============================================================
// Alerts to the business owner and team.
//
// Every alert lands in the Sellora bell (notifications table) for the
// people who should get it, and rings their phone through the Sellora
// app (Firebase push) unless they turned that kind off or it is their
// quiet hours. Rules: src/lib/notifications/alert-rules.ts.
//
// The old ntfy route still works while OWNER_ALERT_NTFY_TOPIC is set,
// so nothing is lost while phones move over to the Sellora app.
// Best-effort: never throws, never blocks the customer reply.
// ============================================================

import { supabaseAdmin } from '@/lib/automations/admin-client'
import {
  DEFAULT_PREFS,
  deliveryFor,
  type AlertKind,
  type AlertPrefs,
  type AlertPriority,
} from '@/lib/notifications/alert-rules'
import { sendPush } from '@/lib/notifications/fcm'

export type { AlertPriority } from '@/lib/notifications/alert-rules'

const SITE = () => (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/$/, '')

/** In-app path for a link: our own absolute URLs become "/inbox?c=…". */
export function toAppPath(link: string | null | undefined): string | null {
  if (!link) return null
  if (link.startsWith('/')) return link
  try {
    const u = new URL(link)
    const site = new URL(SITE())
    return u.host === site.host ? `${u.pathname}${u.search}${u.hash}` : link
  } catch {
    return null
  }
}

export interface AlertArgs {
  /** Business the alert belongs to. Without it only the old ntfy route is used. */
  accountId?: string | null
  kind?: AlertKind
  title: string
  message: string
  priority?: AlertPriority
  /** Link opened when the alert is tapped. */
  click?: string
  /** Only these people (e.g. a test alert to yourself). */
  onlyUserIds?: string[]
}

export async function alertOwner(args: AlertArgs): Promise<{ people: number; pushed: number; error?: string }> {
  const out = { people: 0, pushed: 0 } as { people: number; pushed: number; error?: string }
  await Promise.all([
    sendNtfy(args),
    args.accountId
      ? deliver(args as AlertArgs & { accountId: string }).then(
          (r) => Object.assign(out, r),
          (err) => {
            console.warn('[alerts] failed:', err)
            out.error = err instanceof Error ? err.message : String(err)
          },
        )
      : Promise.resolve(),
  ])
  return out
}

async function deliver(args: AlertArgs & { accountId: string }) {
  const db = supabaseAdmin()
  const kind: AlertKind = args.kind ?? 'system'
  const priority: AlertPriority = args.priority ?? 'default'
  const now = new Date()

  let q = db.from('profiles').select('user_id, account_role').eq('account_id', args.accountId)
  if (args.onlyUserIds?.length) q = q.in('user_id', args.onlyUserIds)
  const { data: people, error } = await q
  if (error) throw new Error(error.message)
  if (!people?.length) return { people: 0, pushed: 0 }

  const { data: prefRows } = await db
    .from('notification_prefs')
    .select('*')
    .eq('account_id', args.accountId)
    .in('user_id', people.map((p) => p.user_id))
  const prefs = new Map((prefRows ?? []).map((p) => [p.user_id as string, { ...DEFAULT_PREFS, ...p } as AlertPrefs]))

  // A test alert to yourself skips the role, mute and quiet-hour rules.
  const plan = people
    .map((p) => {
      const pr = prefs.get(p.user_id) ?? DEFAULT_PREFS
      const d = args.onlyUserIds?.length ? { bell: true, push: pr.push_enabled } : deliveryFor(pr, p.account_role as string, kind, priority, now)
      return { userId: p.user_id as string, ...d }
    })
    .filter((p) => p.bell)
  if (!plan.length) return { people: 0, pushed: 0 }

  const link = toAppPath(args.click)
  const { data: rows, error: insErr } = await db
    .from('notifications')
    .insert(
      plan.map((p) => ({
        account_id: args.accountId,
        user_id: p.userId,
        type: 'alert',
        kind,
        priority,
        link,
        title: args.title.slice(0, 200),
        body: args.message.slice(0, 3000),
      })),
    )
    .select('id, user_id')
  if (insErr) throw new Error(insErr.message)

  const pushUsers = plan.filter((p) => p.push).map((p) => p.userId)
  if (!pushUsers.length) return { people: plan.length, pushed: 0 }
  const { data: devices } = await db
    .from('push_devices')
    .select('token, user_id')
    .eq('account_id', args.accountId)
    .in('user_id', pushUsers)
  if (!devices?.length) return { people: plan.length, pushed: 0 }

  const idFor = new Map((rows ?? []).map((r) => [r.user_id as string, r.id as string]))
  let pushed = 0
  const dead: string[] = []
  let pushError: string | undefined
  for (const userId of pushUsers) {
    const tokens = devices.filter((d) => d.user_id === userId).map((d) => d.token as string)
    if (!tokens.length) continue
    const r = await sendPush(tokens, {
      title: args.title,
      body: args.message,
      link: link ? (link.startsWith('/') ? `${SITE()}${link}` : link) : null,
      priority,
      kind,
      notificationId: idFor.get(userId),
    })
    pushed += r.sent
    dead.push(...r.dead)
    pushError ??= r.error
    if (r.sent && idFor.get(userId)) await db.from('notifications').update({ pushed_at: new Date().toISOString() }).eq('id', idFor.get(userId)!)
  }
  if (dead.length) await db.from('push_devices').delete().in('token', dead)
  if (pushError) console.warn('[alerts] push:', pushError)
  return { people: plan.length, pushed, error: pushError }
}

async function sendNtfy(args: AlertArgs): Promise<void> {
  const topic = process.env.OWNER_ALERT_NTFY_TOPIC
  if (!topic || args.onlyUserIds?.length) return
  const server = process.env.OWNER_ALERT_NTFY_SERVER || 'https://ntfy.sh'
  try {
    const ctrl = new AbortController()
    const t = setTimeout(() => ctrl.abort(), 8_000)
    await fetch(`${server}/${encodeURIComponent(topic)}`, {
      method: 'POST',
      signal: ctrl.signal,
      headers: {
        // ntfy headers must be ASCII; the body carries the full text.
        Title: args.title.replace(/[^\x20-\x7E]/g, '').slice(0, 120),
        Priority: args.priority === 'high' ? 'high' : 'default',
        Tags: args.priority === 'high' ? 'moneybag' : 'speech_balloon',
        ...(args.click ? { Click: args.click.startsWith('/') ? `${SITE()}${args.click}` : args.click } : {}),
      },
      body: args.message.slice(0, 3000),
    })
    clearTimeout(t)
  } catch (err) {
    console.warn('[owner alert] ntfy failed:', err)
  }
}

/** Link to a conversation in the CRM inbox. */
export function inboxLink(conversationId: string): string {
  return `${SITE()}/inbox?c=${conversationId}`
}

/**
 * Save a "stopped working" error on a store or lead feed, and alert the
 * owner only when it first breaks (not every 30 minutes after).
 */
export async function markBroken(
  db: ReturnType<typeof supabaseAdmin>,
  a: { table: 'sales_channels' | 'lead_feeds'; id: string; accountId: string; name: string; message: string; link: string; extra?: Record<string, unknown> },
): Promise<void> {
  const patch = { ...(a.extra ?? {}), status: 'error', last_error: a.message.slice(0, 500) }
  const { data: flipped } = await db.from(a.table).update(patch).eq('id', a.id).neq('status', 'error').select('id')
  if (!flipped?.length) {
    await db.from(a.table).update(patch).eq('id', a.id)
    return
  }
  await alertOwner({
    accountId: a.accountId,
    kind: 'system',
    title: `${a.name} stopped working`,
    message: a.message.slice(0, 400),
    click: a.link,
  })
}
