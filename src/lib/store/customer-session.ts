// Store customer accounts: sign-in codes and the signed session cookie.
// A buyer types their email, gets a 6-digit code from the store's own
// mailbox, and the cookie then names their store_customers row for 30 days.

import { createHash, createHmac, randomInt, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'

const DAYS = 30

function key(): Buffer {
  const k = process.env.ENCRYPTION_KEY
  if (!k) throw new Error('ENCRYPTION_KEY is not set')
  return Buffer.from(`store-customer:${k}`, 'utf8')
}

export const customerCookieName = (token: string) => `ob_c_${token.slice(0, 16)}`

export function signCustomer(customerId: string, accountId: string, now = Date.now()): string {
  const body = `${customerId}.${accountId}.${now + DAYS * 86400_000}`
  return `${body}.${createHmac('sha256', key()).update(body).digest('base64url').slice(0, 32)}`
}

/** The customer id in a valid, unexpired cookie for this account, else null. */
export function readCustomer(value: string | undefined | null, accountId: string, now = Date.now()): string | null {
  if (!value) return null
  const parts = value.split('.')
  if (parts.length !== 4) return null
  const [cid, acc, exp, sig] = parts
  if (acc !== accountId || !(Number(exp) > now)) return null
  const want = createHmac('sha256', key()).update(`${cid}.${acc}.${exp}`).digest('base64url').slice(0, 32)
  const a = Buffer.from(sig)
  const b = Buffer.from(want)
  return a.length === b.length && timingSafeEqual(a, b) ? cid : null
}

export const cookieMaxAge = DAYS * 86400

export const hashCode = (accountId: string, email: string, code: string) =>
  createHash('sha256').update(`${accountId}|${email}|${code}|${process.env.ENCRYPTION_KEY ?? ''}`).digest('hex')

export const newCode = () => String(randomInt(0, 1_000_000)).padStart(6, '0')

export interface StoreCustomer {
  id: string
  email: string
  name: string | null
  phone: string | null
  address: Record<string, string>
  accepts_marketing: boolean
}

export async function loadCustomer(db: SupabaseClient, accountId: string, id: string | null): Promise<StoreCustomer | null> {
  if (!id || !/^[0-9a-f-]{36}$/i.test(id)) return null
  const { data } = await db
    .from('store_customers')
    .select('id, email, name, phone, address, accepts_marketing, disabled')
    .eq('id', id)
    .eq('account_id', accountId)
    .maybeSingle()
  if (!data || data.disabled) return null
  return data as StoreCustomer
}
