// ============================================================
// Resellers: price tiers, reorder timing and standing orders.
// The scheduled job turns what falls due into tasks for the owner;
// it never messages a buyer.
// ============================================================

import type { supabaseAdmin } from '@/lib/automations/admin-client'

type Db = ReturnType<typeof supabaseAdmin>

export const RESELLER_KINDS = ['salon', 'shop', 'distributor', 'wholesaler', 'online', 'other'] as const
export type ResellerKind = (typeof RESELLER_KINDS)[number]
export const isResellerKind = (v: unknown): v is ResellerKind => typeof v === 'string' && (RESELLER_KINDS as readonly string[]).includes(v)

/** YYYY-MM-DD plus n days. */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + days)
  return d.toISOString().slice(0, 10)
}

/** When a reseller should order again, or null when we can't tell. */
export function reorderDueOn(lastOrderOn: string | null, reorderDays: number | null): string | null {
  return lastOrderOn && reorderDays ? addDays(lastOrderOn, reorderDays) : null
}

/** Due and not yet reminded for this cycle. */
export function needsReorderReminder(
  r: { last_order_on: string | null; reorder_days: number | null; last_reminded_on: string | null },
  today: string,
): boolean {
  const due = reorderDueOn(r.last_order_on, r.reorder_days)
  if (!due || due > today) return false
  return !r.last_reminded_on || r.last_reminded_on < due
}

export function needsStandingReminder(s: { active: boolean; next_due_on: string; last_reminded_on: string | null }, today: string): boolean {
  if (!s.active || s.next_due_on > today) return false
  return !s.last_reminded_on || s.last_reminded_on < s.next_due_on
}

/** Next due date after marking a standing order done, never in the past. */
export function nextStandingDue(nextDueOn: string, everyDays: number, today: string): string {
  let d = addDays(nextDueOn, everyDays)
  for (let i = 0; d <= today && i < 1000; i++) d = addDays(d, everyDays)
  return d
}

/** Price after a tier's discount, to the cent. */
export function tierPrice(listPrice: number, discountPct: number): number {
  return Math.round(listPrice * (1 - Math.min(90, Math.max(0, discountPct)) / 100) * 100) / 100
}

/** Typical gap between a buyer's past order dates (median, in days). */
export function typicalGapDays(orderDates: string[]): number | null {
  const days = [...new Set(orderDates.map((d) => d.slice(0, 10)))].sort()
  if (days.length < 2) return null
  const gaps: number[] = []
  for (let i = 1; i < days.length; i++) gaps.push(Math.round((Date.parse(days[i]) - Date.parse(days[i - 1])) / 86_400_000))
  gaps.sort((a, b) => a - b)
  const mid = Math.floor(gaps.length / 2)
  return gaps.length % 2 ? gaps[mid] : Math.round((gaps[mid - 1] + gaps[mid]) / 2)
}

export interface ReminderRun {
  reorder_tasks: number
  standing_tasks: number
}

/** Scheduled: make tasks for resellers due to reorder and standing orders due. */
export async function runResellerReminders(db: Db, today = new Date().toISOString().slice(0, 10)): Promise<ReminderRun> {
  const out: ReminderRun = { reorder_tasks: 0, standing_tasks: 0 }

  const { data: resellers } = await db
    .from('resellers')
    .select('id, account_id, contact_id, name, company, last_order_on, reorder_days, last_reminded_on')
    .not('reorder_days', 'is', null)
    .not('last_order_on', 'is', null)
    .limit(5000)
  for (const r of resellers ?? []) {
    if (!needsReorderReminder(r as never, today)) continue
    // Claim first so two runs never make two tasks.
    const { data: claimed } = await db
      .from('resellers')
      .update({ last_reminded_on: today })
      .eq('id', r.id)
      .or(`last_reminded_on.is.null,last_reminded_on.lt.${reorderDueOn(r.last_order_on as string, r.reorder_days as number)}`)
      .select('id')
      .maybeSingle()
    if (!claimed) continue
    const { error } = await db.from('tasks').insert({
      account_id: r.account_id,
      title: `Reorder due: ${r.company || r.name}`.slice(0, 300),
      notes: `Usually orders every ${r.reorder_days} days; last order ${r.last_order_on}.`,
      due_at: new Date().toISOString(),
      priority: 'normal',
      contact_id: r.contact_id,
      source: 'reorder',
    })
    if (!error) out.reorder_tasks++
  }

  const { data: standing } = await db
    .from('standing_orders')
    .select('id, account_id, description, next_due_on, last_reminded_on, active, reseller:resellers(name, company, contact_id)')
    .eq('active', true)
    .lte('next_due_on', today)
    .limit(5000)
  for (const s of standing ?? []) {
    if (!needsStandingReminder(s as never, today)) continue
    const { data: claimed } = await db
      .from('standing_orders')
      .update({ last_reminded_on: today })
      .eq('id', s.id)
      .or(`last_reminded_on.is.null,last_reminded_on.lt.${s.next_due_on}`)
      .select('id')
      .maybeSingle()
    if (!claimed) continue
    const rs = (Array.isArray(s.reseller) ? s.reseller[0] : s.reseller) as { name?: string; company?: string; contact_id?: string } | null
    const { error } = await db.from('tasks').insert({
      account_id: s.account_id,
      title: `Standing order due: ${rs?.company || rs?.name || 'reseller'}`.slice(0, 300),
      notes: String(s.description).slice(0, 2000),
      due_at: new Date().toISOString(),
      priority: 'high',
      contact_id: rs?.contact_id ?? null,
      source: 'standing_order',
    })
    if (!error) out.standing_tasks++
  }
  return out
}
