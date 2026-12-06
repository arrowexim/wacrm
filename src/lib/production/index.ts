// ============================================================
// Manufacturing: production orders, work stages, worker output and
// quality checks, for any business. Pure helpers; the API saves.
// ============================================================

export type ProductionStatus = 'planned' | 'in_progress' | 'done' | 'cancelled'
export const PRODUCTION_STATUSES: ProductionStatus[] = ['planned', 'in_progress', 'done', 'cancelled']
export const isProductionStatus = (v: unknown): v is ProductionStatus =>
  typeof v === 'string' && (PRODUCTION_STATUSES as string[]).includes(v)

/** Used when the owner gives no stages. Any business can type its own. */
export const DEFAULT_STAGES = ['Prepare', 'Make', 'Quality check', 'Pack']

export interface ProductionLog {
  stage: string
  worker: string | null
  qty_good: number
  qty_rejected: number
  qc: 'pass' | 'fail' | null
  created_at: string
}

/** "Sorting, Washing\nWefting" → clean, unique stage names (max 12). */
export function parseStages(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === 'string' ? raw.split(/[,\n]/) : []
  const out: string[] = []
  const seen = new Set<string>()
  for (const s of list) {
    if (typeof s !== 'string') continue
    const t = s.trim().slice(0, 80)
    if (!t || seen.has(t.toLowerCase())) continue
    seen.add(t.toLowerCase())
    out.push(t)
    if (out.length >= 12) break
  }
  return out.length ? out : [...DEFAULT_STAGES]
}

/** Next order number after the ones in use, e.g. MO-0007. */
export function nextOrderNumber(existing: (string | null)[]): string {
  let max = 0
  for (const n of existing) {
    const m = /^MO-(\d+)$/.exec(n ?? '')
    if (m) max = Math.max(max, Number(m[1]))
  }
  return `MO-${String(max + 1).padStart(4, '0')}`
}

export interface OrderProgress {
  /** Good pieces out of the last stage: what's finished. */
  done: number
  rejected: number
  byStage: { stage: string; good: number; rejected: number }[]
  byWorker: { worker: string; good: number; rejected: number; entries: number }[]
  qc: { pass: number; fail: number }
}

const r2 = (n: number) => Math.round(n * 100) / 100

/** Totals for one order from its work entries. */
export function orderProgress(stages: string[], logs: ProductionLog[]): OrderProgress {
  const st = new Map<string, { good: number; rejected: number }>()
  for (const s of stages) st.set(s, { good: 0, rejected: 0 })
  const wk = new Map<string, { good: number; rejected: number; entries: number }>()
  let rejected = 0
  const qc = { pass: 0, fail: 0 }
  for (const l of logs) {
    const good = Number(l.qty_good) || 0
    const bad = Number(l.qty_rejected) || 0
    const s = st.get(l.stage) ?? { good: 0, rejected: 0 }
    s.good += good
    s.rejected += bad
    st.set(l.stage, s)
    rejected += bad
    const name = l.worker?.trim() || 'Not named'
    const w = wk.get(name) ?? { good: 0, rejected: 0, entries: 0 }
    w.good += good
    w.rejected += bad
    w.entries++
    wk.set(name, w)
    if (l.qc === 'pass') qc.pass++
    if (l.qc === 'fail') qc.fail++
  }
  const last = stages[stages.length - 1]
  return {
    done: r2(last ? (st.get(last)?.good ?? 0) : 0),
    rejected: r2(rejected),
    byStage: [...st.entries()].map(([stage, v]) => ({ stage, good: r2(v.good), rejected: r2(v.rejected) })),
    byWorker: [...wk.entries()]
      .map(([worker, v]) => ({ worker, good: r2(v.good), rejected: r2(v.rejected), entries: v.entries }))
      .sort((a, b) => b.good - a.good),
    qc,
  }
}

/** Reject rate as a percent of everything that went through. */
export function rejectRate(good: number, rejected: number): number {
  const total = good + rejected
  return total > 0 ? Math.round((rejected / total) * 1000) / 10 : 0
}

export interface LogInput {
  stage: string
  worker: string | null
  qty_good: number
  qty_rejected: number
  qc: 'pass' | 'fail' | null
  note: string | null
}

/** Check one work entry against the order's stages. */
export function cleanLog(raw: unknown, stages: string[]): LogInput | string {
  const o = (raw ?? {}) as Record<string, unknown>
  const stage = typeof o.stage === 'string' ? o.stage.trim() : ''
  if (!stages.includes(stage)) return 'Pick one of this order’s stages.'
  const good = Number(o.qty_good ?? 0)
  const bad = Number(o.qty_rejected ?? 0)
  if (!Number.isFinite(good) || good < 0 || !Number.isFinite(bad) || bad < 0) return 'Quantities can’t be negative.'
  if (good === 0 && bad === 0 && !o.qc) return 'Enter the good or rejected pieces, or a quality-check result.'
  if (good > 1_000_000 || bad > 1_000_000) return 'That quantity is too large.'
  const qc = o.qc === 'pass' || o.qc === 'fail' ? o.qc : null
  const str = (v: unknown, max: number) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, max) : null)
  return { stage, worker: str(o.worker, 80), qty_good: r2(good), qty_rejected: r2(bad), qc, note: str(o.note, 1000) }
}
