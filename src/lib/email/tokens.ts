import { createHmac, timingSafeEqual } from 'node:crypto'

/**
 * Signed, unguessable tokens for the links inside campaign emails
 * (unsubscribe, open pixel, click redirect). The token carries the
 * recipient row id and a purpose; the signature uses ENCRYPTION_KEY so
 * nobody can forge an unsubscribe for someone else.
 */

type Purpose = 'u' | 'o' | 'c'

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(k, 'utf8')
}

function sig(purpose: Purpose, id: string): string {
  return createHmac('sha256', key()).update(`email:${purpose}:${id}`).digest('base64url').slice(0, 22)
}

export function makeToken(purpose: Purpose, recipientId: string): string {
  return `${recipientId}.${sig(purpose, recipientId)}`
}

/** Returns the recipient id when the token is genuine, else null. */
export function readToken(purpose: Purpose, token: string | null | undefined): string | null {
  if (!token) return null
  const dot = token.lastIndexOf('.')
  if (dot < 1) return null
  const id = token.slice(0, dot)
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null
  const got = Buffer.from(token.slice(dot + 1))
  const want = Buffer.from(sig(purpose, id))
  if (got.length !== want.length || !timingSafeEqual(got, want)) return null
  return id
}

/** Signs a click-tracking destination so the redirect can't be pointed anywhere else. */
export function linkSig(recipientId: string, url: string): string {
  return createHmac('sha256', key()).update(`email:link:${recipientId}:${url}`).digest('base64url').slice(0, 16)
}

export function checkLinkSig(recipientId: string, url: string, s: string | null): boolean {
  if (!s) return false
  const a = Buffer.from(s)
  const b = Buffer.from(linkSig(recipientId, url))
  return a.length === b.length && timingSafeEqual(a, b)
}

export function siteOrigin(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL || 'https://crm.arrowexim.com').replace(/\/+$/, '')
}
