// ============================================================
// Repair Wix-imported contacts that got the wrong country code.
//
// Until Dec 2026 the Wix contacts import put the default code (+91) in
// front of every number Wix stored without one, so a US customer's
// "713 555 1234" was saved as +91 7135551234. This re-reads the Wix
// contacts page by page, works out the right number from the customer's
// own country, and:
//   • updates the CRM contact to the right number, or
//   • when a contact with the right number already exists, merges:
//     fills its missing email/name and deletes the wrong copy — but only
//     if the wrong copy has no chats, deals, invoices, quotes, leads,
//     notes or other history (otherwise it is left and reported).
// A CRM contact is only touched when its email (or, with no email, its
// name) matches the Wix contact, so nothing else is ever changed.
// `apply: false` changes nothing and returns what would happen.
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { listContactsPageWix, type WixContactRow, type WixCreds } from '@/lib/channels/wix'
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils'
import { withCountryCode } from './parse-contact-csv'
import { dialCodeForCountry, toInternationalDigits } from './country-dial-codes'

export interface RepairSample {
  name: string | null
  email: string | null
  from: string
  to: string | null
  country: string | null
  action: 'update' | 'merge' | 'no_country' | 'has_history' | 'not_matched'
}

export interface RepairPageResult {
  total: number
  nextOffset: number
  done: boolean
  updated: number
  merged: number
  noCountry: number
  hasHistory: number
  notMatched: number
  samples: RepairSample[]
}

/** Pure: which number the old import saved, and which it should have. */
export function repairTarget(
  r: WixContactRow,
  oldDial: string,
  fallbackDial: string | null,
): { wrong: string; correct: string | null } | null {
  const raw = r.phoneRaw
  if (!raw || raw.trim().startsWith('+')) return null
  const wrong = parseInternationalPhone(withCountryCode(raw, oldDial))
  // Only numbers the old import actually prefixed with the default code.
  if (!wrong || !wrong.startsWith(oldDial)) return null
  const countryDial = dialCodeForCountry(r.country)
  let correct: string | null = null
  if (countryDial) correct = toInternationalDigits(raw, countryDial)
  else if (fallbackDial) {
    // No country in Wix: use the fallback only for a plain 10-digit
    // national number. For +1 it must also look like a North American
    // number (area code and exchange don't start with 0 or 1).
    const d = raw.replace(/\D/g, '')
    const nanp = /^[2-9]\d{2}[2-9]\d{6}$/.test(d)
    if (d.length === 10 && (fallbackDial !== '1' || nanp)) correct = toInternationalDigits(raw, fallbackDial)
  }
  if (correct === wrong) return null
  return { wrong, correct }
}

const HISTORY_TABLES = [
  'conversations', 'deals', 'invoices', 'quotations', 'leads', 'lead_offers', 'contact_notes',
  'complaints', 'resellers', 'buyer_outbox', 'buyer_portal_links',
]

async function hasHistory(db: SupabaseClient, contactId: string): Promise<boolean> {
  for (const t of HISTORY_TABLES) {
    const { count, error } = await db.from(t).select('contact_id', { count: 'exact', head: true }).eq('contact_id', contactId)
    if (error) return true // can't tell → treat as history, never delete
    if ((count ?? 0) > 0) return true
  }
  return false
}

const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))
const norm = (s: string | null | undefined) => (s ?? '').trim().toLowerCase()

export async function repairWixPhonesPage(
  db: SupabaseClient,
  accountId: string,
  creds: WixCreds,
  offset: number,
  opts: { apply: boolean; oldDial?: string; fallbackDial?: string | null },
): Promise<RepairPageResult> {
  const oldDial = opts.oldDial ?? '91'
  const page = await listContactsPageWix(creds, offset)
  const res: RepairPageResult = {
    total: page.total,
    nextOffset: offset + page.contacts.length,
    done: !page.hasNext || page.contacts.length === 0,
    updated: 0,
    merged: 0,
    noCountry: 0,
    hasHistory: 0,
    notMatched: 0,
    samples: [],
  }

  const work = page.contacts
    .map((r) => ({ r, t: repairTarget(r, oldDial, opts.fallbackDial ?? null) }))
    .filter((x): x is { r: WixContactRow; t: { wrong: string; correct: string | null } } => !!x.t)
  if (!work.length) return res

  // CRM contacts saved under the wrong number, and any already on the right one.
  type Row = { id: string; email: string | null; name: string | null; phone_normalized: string }
  const byNum = new Map<string, Row>()
  const nums = [...new Set(work.flatMap((w) => [w.t.wrong, ...(w.t.correct ? [w.t.correct] : [])]))]
  for (const part of chunks(nums, 150)) {
    const { data, error } = await db
      .from('contacts')
      .select('id, email, name, phone_normalized')
      .eq('account_id', accountId)
      .in('phone_normalized', part)
    if (error) throw new Error(error.message)
    for (const c of (data ?? []) as Row[]) byNum.set(c.phone_normalized, c)
  }

  const claimed = new Set<string>()
  const sample = (s: RepairSample) => {
    if (res.samples.length < 25) res.samples.push(s)
  }

  for (const { r, t } of work) {
    const wrongRow = byNum.get(t.wrong)
    if (!wrongRow) continue // never imported under the wrong number
    const base = { name: r.name, email: r.email, from: `+${t.wrong}`, country: r.country ?? null }
    const sameContact = r.email ? norm(wrongRow.email) === norm(r.email) : norm(wrongRow.name) === norm(r.name)
    if (!sameContact) {
      res.notMatched++
      continue
    }
    if (!t.correct) {
      res.noCountry++
      sample({ ...base, to: null, action: 'no_country' })
      continue
    }
    const target = byNum.get(t.correct)
    if (target && target.id !== wrongRow.id) {
      // Merge into the contact that already has the right number.
      if (await hasHistory(db, wrongRow.id)) {
        res.hasHistory++
        sample({ ...base, to: `+${t.correct}`, action: 'has_history' })
        continue
      }
      sample({ ...base, to: `+${t.correct}`, action: 'merge' })
      if (opts.apply) {
        const patch: Record<string, string> = {}
        if (!target.email && wrongRow.email) patch.email = wrongRow.email
        if (!target.name && wrongRow.name) patch.name = wrongRow.name
        if (Object.keys(patch).length) {
          const { error } = await db.from('contacts').update(patch).eq('id', target.id).eq('account_id', accountId)
          if (error) throw new Error(error.message)
        }
        const { error } = await db.from('contacts').delete().eq('id', wrongRow.id).eq('account_id', accountId)
        if (error) throw new Error(error.message)
      }
      res.merged++
      continue
    }
    if (claimed.has(t.correct)) {
      res.notMatched++
      continue
    }
    claimed.add(t.correct)
    sample({ ...base, to: `+${t.correct}`, action: 'update' })
    if (opts.apply) {
      const { error } = await db
        .from('contacts')
        .update({ phone: `+${t.correct}` })
        .eq('id', wrongRow.id)
        .eq('account_id', accountId)
      if (error) throw new Error(error.message)
    }
    res.updated++
  }
  return res
}
