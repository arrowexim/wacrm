import { linkSig, makeToken, siteOrigin } from './tokens'

/**
 * Turns a campaign's HTML into the email one recipient gets:
 *   • merge tags: {{first_name}} {{name}} {{company}} {{email}}
 *     with fallbacks, e.g. {{first_name|there}}
 *   • a hidden preheader (the grey preview line in the inbox)
 *   • links rewritten through the click tracker (optional)
 *   • an open pixel (optional)
 *   • a footer with the sender's postal address and an unsubscribe link
 *     (required by CAN-SPAM / GDPR and by Gmail/Yahoo for bulk senders)
 * Also builds the plain-text part.
 */

export interface MergeFields {
  name?: string | null
  company?: string | null
  email: string
}

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function firstName(name: string | null | undefined): string {
  const n = (name ?? '').trim()
  if (!n || n.includes('@')) return ''
  const first = n.split(/\s+/)[0]
  return first.charAt(0).toUpperCase() + first.slice(1).toLowerCase()
}

/** Replaces merge tags. `html` escapes the values for HTML. */
export function mergeTags(input: string, f: MergeFields, html: boolean): string {
  const values: Record<string, string> = {
    first_name: firstName(f.name),
    name: (f.name ?? '').includes('@') ? '' : (f.name ?? '').trim(),
    company: (f.company ?? '').trim(),
    email: f.email,
  }
  return input.replace(/\{\{\s*([a-z_]+)\s*(?:\|([^}]*))?\}\}/gi, (whole, k: string, fallback?: string) => {
    const key = k.toLowerCase()
    if (!(key in values)) return whole
    const v = values[key] || (fallback ?? '').trim()
    return html ? esc(v) : v
  })
}

export function htmlToText(html: string): string {
  return html
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, '')
    .replace(/<a\s[^>]*href=["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi, (_m, href: string, label: string) => {
      const l = label.replace(/<[^>]+>/g, '').trim()
      return l && l !== href ? `${l} (${href})` : href
    })
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/[ \t]+\n/g, '\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

/** Wraps http(s) links for click tracking; leaves mailto/tel/unsubscribe alone. */
export function trackLinks(html: string, recipientId: string): string {
  const t = makeToken('c', recipientId)
  return html.replace(/(<a\s[^>]*href=)(["'])(https?:\/\/[^"']+)\2/gi, (_m, pre: string, q: string, url: string) => {
    if (url.includes('/api/public/email/')) return `${pre}${q}${url}${q}`
    const decoded = url.replace(/&amp;/g, '&')
    return `${pre}${q}${siteOrigin()}/api/public/email/c?t=${t}&amp;u=${encodeURIComponent(decoded)}&amp;s=${linkSig(recipientId, decoded)}${q}`
  })
}

export interface RenderInput {
  subject: string
  preheader: string
  html: string
  fromName: string
  footerAddress: string
  recipientId: string
  fields: MergeFields
  trackOpens: boolean
  trackClicks: boolean
}

export function unsubscribeUrl(recipientId: string): string {
  return `${siteOrigin()}/api/public/email/u?t=${makeToken('u', recipientId)}`
}

export function renderEmail(r: RenderInput): { subject: string; html: string; text: string; unsubscribeUrl: string } {
  const unsub = unsubscribeUrl(r.recipientId)
  const subject = mergeTags(r.subject, r.fields, false).replace(/[\r\n]+/g, ' ').trim()
  let body = mergeTags(r.html, r.fields, true)
  if (r.trackClicks) body = trackLinks(body, r.recipientId)

  const pre = r.preheader.trim()
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;mso-hide:all">${esc(mergeTags(r.preheader, r.fields, false))}&#8203;&nbsp;&#8203;&nbsp;&#8203;&nbsp;</div>`
    : ''
  const footer = `<div style="margin-top:32px;padding-top:16px;border-top:1px solid #e5e5e5;font:12px/1.5 Arial,sans-serif;color:#777;text-align:center">
${r.fromName ? `${esc(r.fromName)}<br>` : ''}${r.footerAddress ? `${esc(r.footerAddress).replace(/\n/g, '<br>')}<br>` : ''}
You are receiving this because you are a customer or contact of ${esc(r.fromName || 'ours')}.<br>
<a href="${unsub}" style="color:#777;text-decoration:underline">Unsubscribe</a>
</div>`
  const pixel = r.trackOpens
    ? `<img src="${siteOrigin()}/api/public/email/o?t=${makeToken('o', r.recipientId)}" width="1" height="1" alt="" style="display:block;border:0;width:1px;height:1px">`
    : ''

  const isFullDoc = /<html[\s>]/i.test(body)
  const html = isFullDoc
    ? body.replace(/<body([^>]*)>/i, `<body$1>${pre}`).replace(/<\/body>/i, `${footer}${pixel}</body>`)
    : `<!DOCTYPE html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background:#f6f6f6">${pre}
<div style="max-width:600px;margin:0 auto;padding:24px;background:#ffffff;font:15px/1.6 Arial,sans-serif;color:#222">
${body}
${footer}
</div>${pixel}</body></html>`

  const text = `${htmlToText(mergeTags(r.html, r.fields, false))}

--
${r.fromName}${r.footerAddress ? `\n${r.footerAddress}` : ''}
Unsubscribe: ${unsub}`
  return { subject, html, text, unsubscribeUrl: unsub }
}
