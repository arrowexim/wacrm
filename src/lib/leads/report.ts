// Lead source report: which sources and countries bring leads, wins and money.

export interface ReportLead {
  source: string
  source_detail: string | null
  country: string | null
  status: string
  value: number | null
  currency: string | null
}

export interface ReportRow {
  key: string
  leads: number
  open: number
  won: number
  lost: number
  wonValue: number
  conversion: number
}

const SOURCE_LABEL: Record<string, string> = {
  whatsapp: 'WhatsApp', website: 'Website', instagram: 'Instagram', facebook: 'Facebook', ads: 'Ads', referral: 'Referral',
  marketplace: 'Marketplace', email: 'Email', alibaba: 'Alibaba', indiamart: 'IndiaMART', tradeindia: 'TradeIndia',
  globalsources: 'Global Sources', exportersindia: 'ExportersIndia', other: 'Other',
}

export const sourceName = (l: Pick<ReportLead, 'source' | 'source_detail'>) =>
  l.source_detail?.trim() || SOURCE_LABEL[l.source] || l.source

function group(leads: ReportLead[], keyOf: (l: ReportLead) => string): ReportRow[] {
  const m = new Map<string, ReportRow>()
  for (const l of leads) {
    const key = keyOf(l)
    const r = m.get(key) ?? { key, leads: 0, open: 0, won: 0, lost: 0, wonValue: 0, conversion: 0 }
    r.leads++
    if (l.status === 'won') {
      r.won++
      r.wonValue += Number(l.value ?? 0)
    } else if (l.status === 'lost') r.lost++
    else r.open++
    m.set(key, r)
  }
  return [...m.values()]
    .map((r) => ({ ...r, wonValue: Math.round(r.wonValue * 100) / 100, conversion: r.leads ? Math.round((r.won / r.leads) * 1000) / 10 : 0 }))
    .sort((a, b) => b.wonValue - a.wonValue || b.won - a.won || b.leads - a.leads)
}

export function leadReport(leads: ReportLead[]) {
  const t = group(leads, () => 'All')[0] ?? { key: 'All', leads: 0, open: 0, won: 0, lost: 0, wonValue: 0, conversion: 0 }
  return {
    totals: t,
    bySource: group(leads, sourceName),
    byCountry: group(leads, (l) => l.country?.trim() || 'Unknown').slice(0, 15),
  }
}
