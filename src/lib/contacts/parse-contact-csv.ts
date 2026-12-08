/**
 * CSV parsing for the contacts import modal. Shared + unit-tested so
 * tag-column handling stays aligned with phone/name/email/company.
 */

import { isValidE164 } from '@/lib/whatsapp/phone-utils';

export interface ParsedContactRow {
  phone: string;
  name?: string;
  email?: string;
  company?: string;
  /** Tag names from the optional `tags` column (comma/semicolon separated). */
  tagNames: string[];
}

/** Split a CSV cell into unique tag names (case-insensitive de-dupe). */
export function parseTagCell(value: string | undefined): string[] {
  if (!value?.trim()) return [];

  const seen = new Set<string>();
  const names: string[] = [];

  for (const part of value.split(/[,;]/)) {
    const name = part.trim();
    if (!name) continue;
    const key = name.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }

  return names;
}

export interface ParseContactCsvResult {
  rows: ParsedContactRow[];
  /**
   * True when the CSV header includes the required `phone` column.
   * `rows` is empty both when the column is missing and when the file
   * simply has no usable data rows; callers that need to tell those
   * apart (to pick the right error message) read this flag.
   */
  hasPhoneColumn: boolean;
  /** True when the CSV header includes a `tags` column. */
  hasTagsColumn: boolean;
  /** True when the CSV header includes a `company` column. */
  hasCompanyColumn: boolean;
}

/** Header names, lower-cased, that mean the same thing in common exports. */
const PHONE_HEADERS = ['phone', 'phone number', 'mobile', 'mobile phone', 'mobile number', 'whatsapp', 'phone 1 - value', 'primary phone', 'business phone', 'home phone', 'cell', 'telephone']
const EXTRA_PHONE_HEADERS = ['phone 2 - value', 'phone 3 - value', 'other phone', 'home phone', 'business phone']
const NAME_HEADERS = ['name', 'full name', 'display name', 'contact name']
const EMAIL_HEADERS = ['email', 'e-mail', 'email address', 'e-mail address', 'e-mail 1 - value', 'email 1 - value']
const COMPANY_HEADERS = ['company', 'organization', 'organization name', 'organisation', 'business name']
const TAG_HEADERS = ['tags', 'labels', 'groups', 'categories']

/**
 * Parse a contacts CSV. Besides the simple phone,name,email,company,tags
 * layout it reads Google Contacts, Outlook and iPhone exports
 * ("Phone 1 - Value", "First Name"/"Last Name", "E-mail 1 - Value",
 * "Labels"…). Quoted cells may hold commas and line breaks.
 */
export function parseContactCsv(text: string): ParseContactCsvResult {
  const table = parseCsv(text.replace(/^\uFEFF/, ''))
  const empty = { rows: [], hasPhoneColumn: false, hasTagsColumn: false, hasCompanyColumn: false }
  if (table.length < 2) return empty

  const headers = table[0].map((h) => h.trim().toLowerCase().replace(/["']/g, ''))
  const find = (names: string[]) => {
    for (const n of names) {
      const i = headers.indexOf(n)
      if (i >= 0) return i
    }
    return -1
  }

  const phoneIdx = find(PHONE_HEADERS)
  if (phoneIdx === -1) return empty
  const extraPhoneIdx = EXTRA_PHONE_HEADERS.map((n) => headers.indexOf(n)).filter((i) => i >= 0 && i !== phoneIdx)
  const nameIdx = find(NAME_HEADERS)
  const firstIdx = find(['first name', 'given name'])
  const middleIdx = find(['middle name', 'additional name'])
  const lastIdx = find(['last name', 'family name', 'surname'])
  const emailIdx = find(EMAIL_HEADERS)
  const companyIdx = find(COMPANY_HEADERS)
  const tagsIdx = find(TAG_HEADERS)
  const googleLabels = headers[tagsIdx] === 'labels'

  const cell = (values: string[], i: number) => (i >= 0 ? values[i]?.replace(/["']/g, '').trim() || undefined : undefined)
  // Google joins several values in one cell with " ::: "; use the first.
  const first = (v: string | undefined) => v?.split(' ::: ')[0]?.trim() || undefined

  const rows: ParsedContactRow[] = []
  for (let i = 1; i < table.length; i++) {
    const values = table[i]
    if (values.every((v) => !v.trim())) continue

    // A row with no usable phone is kept: dedupeByPhone counts it as
    // "no phone" so the import result can say so instead of the row
    // just vanishing.
    let phone = first(cell(values, phoneIdx)) ?? ''
    for (const j of extraPhoneIdx) {
      if (phone) break
      phone = first(cell(values, j)) ?? ''
    }

    const fullName = cell(values, nameIdx) ?? ([cell(values, firstIdx), cell(values, middleIdx), cell(values, lastIdx)].filter(Boolean).join(' ') || undefined)
    let tagNames = tagsIdx >= 0 ? parseTagCell(values[tagsIdx]?.replace(/["']/g, '')) : []
    if (googleLabels) {
      // "2022 ::: * myContacts ::: * starred" → ["2022"]; starred/myContacts are Google's own.
      tagNames = parseTagCell((values[tagsIdx] ?? '').split(' ::: ').filter((l) => !l.trim().startsWith('*')).join(','))
    }

    rows.push({
      phone,
      name: fullName,
      email: first(cell(values, emailIdx)),
      company: cell(values, companyIdx),
      tagNames,
    })
  }

  return {
    rows,
    hasPhoneColumn: true,
    hasTagsColumn: tagsIdx >= 0,
    hasCompanyColumn: companyIdx >= 0,
  }
}

/** Full CSV parse: quoted cells, escaped quotes ("") and line breaks inside quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cur = ''
  let inQuotes = false
  for (let i = 0; i < text.length; i++) {
    const ch = text[i]
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cur += '"'
          i++
        } else inQuotes = false
      } else cur += ch
    } else if (ch === '"') inQuotes = true
    else if (ch === ',') {
      row.push(cur.trim())
      cur = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++
      row.push(cur.trim())
      rows.push(row)
      row = []
      cur = ''
    } else cur += ch
  }
  if (cur || row.length) {
    row.push(cur.trim())
    rows.push(row)
  }
  return rows
}

/**
 * Put a country code on numbers saved without one, as phone address
 * books often do: "00…" → "+…", a leading trunk 0 → +<code>, 11+
 * digits that already form a valid international number → "+digits"
 * (e.g. US numbers saved as 1718…), and 10 or fewer digits → +<code>.
 * Numbers that already start with "+" are left alone.
 */
export function withCountryCode(raw: string, defaultCode: string): string {
  const v = raw.trim()
  if (!v || v.startsWith('+')) return v
  const digits = v.replace(/\D/g, '')
  const code = defaultCode.replace(/\D/g, '')
  if (!digits) return v
  if (digits.startsWith('00')) return `+${digits.slice(2)}`
  if (digits.startsWith('0')) return code ? `+${code}${digits.replace(/^0+/, '')}` : v
  if (digits.length >= 11 && isValidE164(digits)) return `+${digits}`
  if (code && digits.length >= 6 && digits.length <= 10) return `+${code}${digits}`
  return v
}
