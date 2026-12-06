// ============================================================
// Leads: scoring, WhatsApp auto-capture and pasted-list import.
// Works for any business; nothing here is hair-specific.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'

type Db = ReturnType<typeof supabaseAdmin>

export const LEAD_SOURCES = [
  'whatsapp', 'alibaba', 'indiamart', 'tradeindia', 'globalsources', 'exportersindia', 'website', 'instagram',
  'facebook', 'ads', 'referral', 'marketplace', 'email', 'other',
] as const
export type LeadSource = (typeof LEAD_SOURCES)[number]
export const LEAD_STATUSES = ['new', 'contacted', 'qualified', 'quoted', 'won', 'lost'] as const
export type LeadStatus = (typeof LEAD_STATUSES)[number]
export type LeadScore = 'hot' | 'warm' | 'cold'

export const isLeadSource = (s: unknown): s is LeadSource => typeof s === 'string' && (LEAD_SOURCES as readonly string[]).includes(s)
export const isLeadStatus = (s: unknown): s is LeadStatus => typeof s === 'string' && (LEAD_STATUSES as readonly string[]).includes(s)
export const isLeadScore = (s: unknown): s is LeadScore => s === 'hot' || s === 'warm' || s === 'cold'

const HOT = [
  /\bwholesale\b/i, /\bbulk\b/i, /\bdistribut/i, /\bresell/i, /\bretailer\b/i, /\bprice ?list\b/i,
  /\bcatalog(ue)?\b/i, /\bmoq\b/i, /\bcontainer\b/i, /\bproforma\b/i, /\bquotation\b/i, /\bplace (an |my )?order\b/i,
  /\bpurchase order\b/i, /\bmy (shop|store|salon|company|business)\b/i, /\bprivate label\b/i,
]
const WARM = [
  /\bprice\b/i, /\bcost\b/i, /\bhow much\b/i, /\brate\b/i, /\bsample\b/i, /\bavailab/i, /\bin stock\b/i,
  /\bship(ping)?\b/i, /\bdeliver/i, /\binterested\b/i, /\bdiscount\b/i, /\bpayment\b/i, /\border\b/i, /\bbuy\b/i,
]
const QTY = /\b(\d{2,6})\s*(pcs|pieces|units|kg|kgs|bundles|boxes|cartons|cases|packs|sets|pairs|dozens?|tons?|metres?|meters?|litres?|liters?)\b/i

/** Hot / warm / cold from what the buyer wrote. */
export function scoreLeadText(text: string | null | undefined): LeadScore {
  const t = (text ?? '').slice(0, 2000)
  const qty = t.match(QTY)
  if ((qty && Number(qty[1]) >= 10) || HOT.some((r) => r.test(t))) return 'hot'
  if (WARM.some((r) => r.test(t))) return 'warm'
  return 'cold'
}

// Country from an international phone number (most common prefixes).
const CC: [string, string][] = [
  ['1', 'USA / Canada'], ['44', 'United Kingdom'], ['91', 'India'], ['971', 'UAE'], ['966', 'Saudi Arabia'],
  ['974', 'Qatar'], ['965', 'Kuwait'], ['968', 'Oman'], ['973', 'Bahrain'], ['234', 'Nigeria'], ['233', 'Ghana'],
  ['254', 'Kenya'], ['27', 'South Africa'], ['255', 'Tanzania'], ['256', 'Uganda'], ['237', 'Cameroon'],
  ['225', "Côte d'Ivoire"], ['221', 'Senegal'], ['243', 'DR Congo'], ['33', 'France'], ['49', 'Germany'],
  ['39', 'Italy'], ['34', 'Spain'], ['31', 'Netherlands'], ['32', 'Belgium'], ['41', 'Switzerland'],
  ['46', 'Sweden'], ['47', 'Norway'], ['45', 'Denmark'], ['353', 'Ireland'], ['351', 'Portugal'],
  ['48', 'Poland'], ['7', 'Russia / Kazakhstan'], ['90', 'Turkey'], ['61', 'Australia'], ['64', 'New Zealand'],
  ['65', 'Singapore'], ['60', 'Malaysia'], ['62', 'Indonesia'], ['63', 'Philippines'], ['66', 'Thailand'],
  ['84', 'Vietnam'], ['86', 'China'], ['852', 'Hong Kong'], ['81', 'Japan'], ['82', 'South Korea'],
  ['92', 'Pakistan'], ['880', 'Bangladesh'], ['94', 'Sri Lanka'], ['977', 'Nepal'], ['55', 'Brazil'],
  ['52', 'Mexico'], ['57', 'Colombia'], ['54', 'Argentina'], ['56', 'Chile'], ['51', 'Peru'],
  ['20', 'Egypt'], ['212', 'Morocco'], ['216', 'Tunisia'], ['213', 'Algeria'], ['972', 'Israel'],
  ['962', 'Jordan'], ['961', 'Lebanon'], ['1876', 'Jamaica'], ['1868', 'Trinidad and Tobago'],
]
const CC_SORTED = [...CC].sort((a, b) => b[0].length - a[0].length)

export function countryFromPhone(phone: string | null | undefined): string | null {
  const d = (phone ?? '').replace(/\D/g, '')
  if (d.length < 8) return null
  return CC_SORTED.find(([p]) => d.startsWith(p))?.[1] ?? null
}

/**
 * First message from a contact on WhatsApp -> a lead (once per contact).
 * Never throws; a lead is a nice-to-have next to the message itself.
 */
export async function captureWhatsAppLead(
  db: Db,
  args: { accountId: string; contactId: string; name: string | null; phone: string | null; text: string },
): Promise<void> {
  try {
    await db.from('leads').upsert(
      {
        account_id: args.accountId,
        contact_id: args.contactId,
        name: args.name,
        phone: args.phone,
        country: countryFromPhone(args.phone),
        source: 'whatsapp',
        score: scoreLeadText(args.text),
        interest: args.text.slice(0, 500) || null,
      },
      { onConflict: 'account_id,contact_id', ignoreDuplicates: true },
    )
  } catch (err) {
    console.warn('[leads] capture failed:', err)
  }
}

export interface PastedLead {
  name: string | null
  phone: string | null
  email: string | null
  company: string | null
  country: string | null
  interest: string | null
}

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i
const PHONE = /\+?\d[\d\s().-]{7,}\d/

/**
 * Leads pasted from Alibaba / IndiaMART / TradeIndia / a spreadsheet.
 * With a header row (name, phone, email, company, country, requirement…)
 * columns are matched by name; otherwise each line is read loosely:
 * the email and phone are picked out and the rest becomes the name.
 */
export function parsePastedLeads(raw: string): PastedLead[] {
  const lines = raw.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
  if (lines.length === 0) return []
  const sep = (l: string) => (l.includes('\t') ? '\t' : l.includes(',') ? ',' : null)
  const s0 = sep(lines[0])
  const header = s0 ? lines[0].split(s0).map((h) => h.trim().toLowerCase()) : []
  const col = (re: RegExp) => header.findIndex((h) => re.test(h))
  const idx = {
    name: col(/^(name|contact|buyer|sender|customer)/),
    phone: col(/(phone|mobile|whatsapp|tel)/),
    email: col(/e-?mail/),
    company: col(/(company|business|firm)/),
    country: col(/(country|location|city)/),
    interest: col(/(requirement|product|message|enquiry|inquiry|subject|interest|need)/),
  }
  const hasHeader = s0 !== null && Object.values(idx).filter((i) => i >= 0).length >= 2
  const out: PastedLead[] = []
  for (const line of hasHeader ? lines.slice(1) : lines) {
    let lead: PastedLead
    if (hasHeader) {
      const cells = line.split(s0!).map((c) => c.trim())
      const get = (i: number) => (i >= 0 && cells[i] ? cells[i].slice(0, 300) : null)
      lead = {
        name: get(idx.name), phone: get(idx.phone), email: get(idx.email),
        company: get(idx.company), country: get(idx.country), interest: get(idx.interest),
      }
    } else {
      const email = line.match(EMAIL)?.[0] ?? null
      const phone = line.match(PHONE)?.[0]?.replace(/[^\d+]/g, '') ?? null
      const rest = line.replace(EMAIL, ' ').replace(PHONE, ' ').replace(/[,\t;|]+/g, ' ').replace(/\s+/g, ' ').trim()
      lead = { name: rest.slice(0, 120) || null, phone, email, company: null, country: null, interest: null }
    }
    if (lead.phone) lead.phone = lead.phone.replace(/[^\d+]/g, '') || null
    if (!lead.country) lead.country = countryFromPhone(lead.phone)
    if (lead.name || lead.phone || lead.email) out.push(lead)
  }
  return out.slice(0, 1000)
}
