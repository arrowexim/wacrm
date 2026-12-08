// ============================================================
// Import a connected Wix site's contacts (Contacts v4) into the CRM,
// one page of up to 1000 at a time so a big list (30k+) shows progress
// and never hits a request time limit.
//
// • Contacts with a usable phone are saved with it (+ email).
// • Email-only contacts are saved with an empty phone and the tag
//   "Email only": they can't get WhatsApp, but they're kept for email.
// • A contact that already exists (same phone, or same email) is not
//   duplicated; a missing email or name is filled in.
// Every imported contact gets the tag "Wix".
// ============================================================

import type { SupabaseClient } from '@supabase/supabase-js'
import { parseInternationalPhone } from '@/lib/whatsapp/phone-utils'
import { withCountryCode } from './parse-contact-csv'
import { resolveImportTagIds, assignImportedContactTags } from './resolve-import-tags'
import { listContactsPageWix, type WixContactRow, type WixCreds } from '@/lib/channels/wix'
import { dialCodeForCountry, toInternationalDigits } from './country-dial-codes'

export interface WixImportPageResult {
  total: number
  nextOffset: number
  done: boolean
  imported: number
  emailOnly: number
  updated: number
  skipped: number
}

/**
 * The contact's number in international digits. A number Wix stored without
 * a country code gets the customer's own country (phone country, else
 * address country); only when Wix has no country at all is the import's
 * default code used.
 */
export function wixPhoneDigits(r: WixContactRow, dialCode: string): string | null {
  if (!r.phone) return null
  if (r.phone.trim().startsWith('+')) return parseInternationalPhone(r.phone)
  const dial = dialCodeForCountry(r.country)
  if (dial) return toInternationalDigits(r.phone, dial)
  return parseInternationalPhone(withCountryCode(r.phone, dialCode))
}

/** Pure: clean one page of Wix contacts into rows to save (deduped within the page). */
export function prepareWixContacts(rows: WixContactRow[], dialCode: string) {
  const seenPhone = new Set<string>()
  const seenEmail = new Set<string>()
  const out: { phone: string; email: string | null; name: string | null; company: string | null }[] = []
  let skipped = 0
  for (const r of rows) {
    const digits = r.phone ? wixPhoneDigits(r, dialCode) : null
    const email = r.email && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.email) ? r.email : null
    if (!digits && !email) {
      skipped++
      continue
    }
    if ((digits && seenPhone.has(digits)) || (!digits && email && seenEmail.has(email))) {
      skipped++
      continue
    }
    if (digits) seenPhone.add(digits)
    if (email) seenEmail.add(email)
    out.push({ phone: digits ? `+${digits}` : '', email, name: r.name, company: r.company })
  }
  return { rows: out, skipped }
}

const chunks = <T,>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n))

export async function importWixContactsPage(
  db: SupabaseClient,
  ctx: { accountId: string; userId: string },
  creds: WixCreds,
  offset: number,
  dialCode: string,
): Promise<WixImportPageResult> {
  const page = await listContactsPageWix(creds, offset)
  const { rows, skipped: badRows } = prepareWixContacts(page.contacts, dialCode)
  let skipped = badRows
  let updated = 0

  // Existing contacts with the same phone or email.
  const byPhone = new Map<string, { id: string; email: string | null; name: string | null }>()
  const byEmail = new Map<string, { id: string; email: string | null; name: string | null }>()
  const phones = rows.filter((r) => r.phone).map((r) => r.phone.slice(1))
  const emails = rows.filter((r) => r.email).map((r) => r.email!)
  for (const part of chunks(phones, 150)) {
    const { data } = await db.from('contacts').select('id, email, name, phone_normalized').eq('account_id', ctx.accountId).in('phone_normalized', part)
    for (const c of data ?? []) byPhone.set(c.phone_normalized as string, c as never)
  }
  for (const part of chunks(emails, 150)) {
    const { data } = await db.from('contacts').select('id, email, name').eq('account_id', ctx.accountId).in('email', part)
    for (const c of data ?? []) if (c.email) byEmail.set((c.email as string).toLowerCase(), c as never)
  }

  const fresh: typeof rows = []
  const tagExisting: string[] = []
  for (const r of rows) {
    const hit = (r.phone && byPhone.get(r.phone.slice(1))) || (r.email && byEmail.get(r.email)) || null
    if (!hit) {
      fresh.push(r)
      continue
    }
    skipped++
    tagExisting.push(hit.id)
    const patch: Record<string, string> = {}
    if (!hit.email && r.email) patch.email = r.email
    if (!hit.name && r.name) patch.name = r.name
    if (Object.keys(patch).length) {
      await db.from('contacts').update(patch).eq('id', hit.id)
      updated++
    }
  }

  const { tagIdByKey } = await resolveImportTagIds(db, {
    accountId: ctx.accountId,
    userId: ctx.userId,
    tagNames: ['Wix', 'Email only'],
    canCreateTags: true,
  })

  let imported = 0
  let emailOnly = 0
  const assignments: { contactId: string; tagNames: string[] }[] = tagExisting.map((id) => ({ contactId: id, tagNames: ['Wix'] }))
  for (const part of chunks(fresh, 500)) {
    const { data, error } = await db
      .from('contacts')
      .insert(part.map((r) => ({ user_id: ctx.userId, account_id: ctx.accountId, phone: r.phone, name: r.name || r.email, email: r.email, company: r.company })))
      .select('id, phone')
    if (error) throw new Error(error.message)
    for (const c of data ?? []) {
      imported++
      const noPhone = !(c.phone as string)
      if (noPhone) emailOnly++
      assignments.push({ contactId: c.id as string, tagNames: noPhone ? ['Wix', 'Email only'] : ['Wix'] })
    }
  }
  await assignImportedContactTags(db, assignments, tagIdByKey)

  const nextOffset = offset + page.contacts.length
  return { total: page.total, nextOffset, done: !page.hasNext || page.contacts.length === 0, imported, emailOnly, updated, skipped }
}
