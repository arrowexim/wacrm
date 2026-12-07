// AI deal coach: which open leads to work on today, and why.
// Pure and tested; the morning run refreshes the AI read for the top
// leads and sends one alert.

export interface CoachLead {
  id: string
  name: string | null
  company: string | null
  phone: string | null
  status: string
  score: 'hot' | 'warm' | 'cold'
  value: number | null
  created_at: string
  last_contacted_at: string | null
  last_reply_at: string | null
  next_followup_at: string | null
  ai_next_step: string | null
  ai_draft: string | null
  ai_scored_at: string | null
}

export interface CoachPick {
  lead: CoachLead
  points: number
  reasons: string[]
}

const DAY = 24 * 3600 * 1000

export function coachRank(leads: CoachLead[], now: Date, limit = 5): CoachPick[] {
  const t = now.getTime()
  const picks: CoachPick[] = []
  for (const l of leads) {
    if (l.status === 'won' || l.status === 'lost') continue
    let p = 0
    const why: string[] = []
    if (l.score === 'hot') { p += 30; why.push('Hot lead') }
    else if (l.score === 'warm') p += 12
    const replied = l.last_reply_at ? t - new Date(l.last_reply_at).getTime() : Infinity
    const contacted = l.last_contacted_at ? new Date(l.last_contacted_at).getTime() : 0
    if (replied < 3 * DAY && (!l.last_reply_at || new Date(l.last_reply_at).getTime() > contacted)) {
      p += 35
      why.push('Replied and is waiting for you')
    }
    if (l.next_followup_at && new Date(l.next_followup_at).getTime() <= t) { p += 20; why.push('Follow-up is due') }
    const age = t - new Date(l.created_at).getTime()
    if (l.status === 'new' && !l.last_contacted_at) {
      p += age < DAY ? 25 : 15
      why.push(age < DAY ? 'New today, nobody has answered yet' : 'Never contacted')
    }
    if (l.status === 'quoted') { p += 15; why.push('Has a quote, close the deal') }
    const v = Number(l.value ?? 0)
    if (v >= 1000) { p += 15; why.push(`Big deal ($${Math.round(v).toLocaleString('en-US')})`) }
    else if (v >= 200) p += 7
    // Leads left alone for weeks slowly drop.
    const last = Math.max(new Date(l.created_at).getTime(), contacted, l.last_reply_at ? new Date(l.last_reply_at).getTime() : 0)
    const idleDays = (t - last) / DAY
    if (idleDays > 30) p -= 15
    if (p <= 0) continue
    picks.push({ lead: l, points: p, reasons: why.slice(0, 3) })
  }
  return picks.sort((a, b) => b.points - a.points || new Date(b.lead.created_at).getTime() - new Date(a.lead.created_at).getTime()).slice(0, limit)
}

/** "YYYY-MM-DD" and hour in a time zone. */
export function localDayHour(now: Date, tz: string): { day: string; hour: number } {
  try {
    const parts = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23' }).formatToParts(now)
    const g = (k: string) => parts.find((x) => x.type === k)?.value ?? ''
    return { day: `${g('year')}-${g('month')}-${g('day')}`, hour: Number(g('hour')) % 24 }
  } catch {
    return { day: now.toISOString().slice(0, 10), hour: now.getUTCHours() }
  }
}
