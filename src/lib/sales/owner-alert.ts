// ============================================================
// Instant phone alert to the owner (ntfy push notifications).
//
// OWNER_ALERT_NTFY_TOPIC = a long random topic name. The owner installs
// the free "ntfy" app and subscribes to that topic. Unset = no alerts.
// Best-effort: never throws, never blocks the customer reply.
// ============================================================

export type AlertPriority = 'high' | 'default'

export async function alertOwner(args: {
  title: string
  message: string
  priority?: AlertPriority
  /** Link opened when the notification is tapped. */
  click?: string
}): Promise<void> {
  const topic = process.env.OWNER_ALERT_NTFY_TOPIC
  if (!topic) return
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
        ...(args.click ? { Click: args.click } : {}),
      },
      body: args.message.slice(0, 3000),
    })
    clearTimeout(t)
  } catch (err) {
    console.warn('[owner alert] failed:', err)
  }
}

/** Link to a conversation in the CRM inbox. */
export function inboxLink(conversationId: string): string {
  const base = process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com'
  return `${base.replace(/\/$/, '')}/inbox?c=${conversationId}`
}
