// Discount codes for website checkout. A code takes a percentage or a
// fixed amount off the goods (after the volume discount); the payment fee
// is worked out again on the lower amount.

import type { SupabaseClient } from '@supabase/supabase-js'
import type { Quote } from '@/lib/sales/pricing'

export interface Discount {
  id: string
  code: string
  kind: 'percent' | 'amount'
  value: number
  min_subtotal: number
  usage_limit: number | null
  used_count: number
  starts_at: string | null
  ends_at: string | null
  active: boolean
}

export type CodedQuote = Quote & { code?: string; codeDiscount?: number }

const round2 = (n: number) => Math.round(n * 100) / 100

export const cleanCode = (raw: unknown): string => (typeof raw === 'string' ? raw.trim().toUpperCase().replace(/\s+/g, '') : '')

/** Why a code can't be used now, or null when it can. */
export function codeProblem(d: Discount | null, goods: number, now = Date.now()): string | null {
  if (!d || !d.active) return "That code isn't valid."
  if (d.starts_at && Date.parse(d.starts_at) > now) return "That code isn't active yet."
  if (d.ends_at && Date.parse(d.ends_at) < now) return 'That code has expired.'
  if (d.usage_limit !== null && d.used_count >= d.usage_limit) return 'That code has been used up.'
  if (goods < Number(d.min_subtotal)) return `That code needs an order of at least $${Number(d.min_subtotal).toFixed(2)}.`
  return null
}

/** The quote with the code's discount added; fee and total worked out again. */
export function applyCode(q: Quote, d: Discount): CodedQuote {
  const goods = round2(q.subtotal - q.discount)
  const off = round2(Math.min(goods, d.kind === 'percent' ? (goods * Number(d.value)) / 100 : Number(d.value)))
  const discount = round2(q.discount + off)
  const fee = round2(((q.subtotal - discount + q.shipping) * q.feePct) / 100)
  const total = round2(q.subtotal - discount + q.shipping + fee)
  return { ...q, discount, fee, total, code: d.code, codeDiscount: off }
}

export async function findCode(db: SupabaseClient, accountId: string, code: string): Promise<Discount | null> {
  if (!/^[A-Z0-9_-]{3,30}$/.test(code)) return null
  const { data } = await db
    .from('store_discounts')
    .select('id, code, kind, value, min_subtotal, usage_limit, used_count, starts_at, ends_at, active')
    .eq('account_id', accountId)
    .eq('code', code)
    .maybeSingle()
  return (data as Discount | null) ?? null
}
