// Store password: stored as a salted hash; visitors who enter it get a
// cookie bound to this store and this password.
import { createHash, timingSafeEqual } from 'node:crypto'

const secret = () => process.env.ENCRYPTION_KEY || 'orchidra-store'

export function hashStorePassword(password: string, accountId: string): string {
  return createHash('sha256').update(`${accountId}:${password}:${secret()}`).digest('hex')
}
export function unlockCookieName(token: string): string {
  return `store_unlock_${token.replace(/[^A-Za-z0-9_-]/g, '').slice(0, 40)}`
}
export function unlockCookieValue(token: string, hash: string): string {
  return createHash('sha256').update(`${token}:${hash}:${secret()}`).digest('hex')
}
export function sameHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false
  return timingSafeEqual(Buffer.from(a), Buffer.from(b))
}
