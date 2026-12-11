// ============================================================
// Export CRM costing: INR cost of finished pieces and order profit.
//
// Production is recorded in batches: X kg of raw hair from a lot goes in,
// finished pieces by product + length (10"-30") come out. The rest is
// wastage (yield = finished kg ÷ raw kg, e.g. 1 kg raw -> 0.65 kg out).
// The raw cost of the batch (raw kg × lot INR per kg) is shared over the
// pieces by their list-price value, so a 30" piece carries more of the cost
// than a 10" one; processing INR per piece is added on top.
// Profit of a paid order (shipping and the payment fee are pass-through,
// shown separately):
//   (goods USD after discount × INR per USD) − stock cost INR
// ============================================================

import { LENGTHS, PRICE_LIST, SAMPLE_KIT, type OrderInput } from '@/lib/sales/pricing'

/** Finished weight of one piece (bundle / tip set), kg. */
export const PIECE_WEIGHT_KG = 0.1

export const STOCK_PRODUCTS = Object.keys(PRICE_LIST)
export const STOCK_LENGTHS: readonly number[] = LENGTHS

/** Raw lots are bought by length grade. */
export const LOT_GRADES = {
  '10-18': { label: '10" - 18"', min: 10, max: 18 },
  '18-28': { label: '18" - 28"', min: 18, max: 28 },
  '28-30': { label: '28" - 30"', min: 28, max: 30 },
} as const
export type LotGrade = keyof typeof LOT_GRADES

export function isLotGrade(g: unknown): g is LotGrade {
  return typeof g === 'string' && g in LOT_GRADES
}

/** A piece can be cut shorter than the raw hair, never longer. */
export function lengthFitsGrade(grade: string, length: number): boolean {
  const g = LOT_GRADES[grade as LotGrade]
  return !g || length <= g.max
}

export interface LotCostInput {
  weight_kg: number
  cost_inr: number
  processing_inr_per_piece: number
}

const round2 = (n: number) => Math.round(n * 100) / 100

export function rawCostPerKg(lot: LotCostInput): number {
  return round2(Number(lot.cost_inr) / Number(lot.weight_kg))
}

export interface BatchLine {
  product: string
  length: number
  qty: number
}

export interface BatchCosting {
  raw_kg: number
  raw_cost_inr: number
  pieces: number
  output_kg: number
  wastage_kg: number
  yield_pct: number
  total_cost_inr: number
  lines: (BatchLine & { unit_cost_inr: number })[]
}

/** Cost one production batch and share it over the pieces by list value. */
export function costBatch(lot: LotCostInput, rawKg: number, items: BatchLine[], pieceKg = PIECE_WEIGHT_KG): BatchCosting {
  const rawCost = rawCostPerKg(lot) * rawKg
  const processing = Number(lot.processing_inr_per_piece || 0)
  const value = (l: BatchLine) => PRICE_LIST[l.product]?.prices[l.length] ?? 0
  const totalValue = items.reduce((s, l) => s + value(l) * l.qty, 0)
  const pieces = items.reduce((s, l) => s + l.qty, 0)
  const outputKg = round3(pieces * pieceKg)
  const lines = items.map((l) => ({
    ...l,
    unit_cost_inr: round2((totalValue > 0 ? (rawCost * value(l)) / totalValue : rawCost / Math.max(pieces, 1)) + processing),
  }))
  return {
    raw_kg: rawKg,
    raw_cost_inr: round2(rawCost),
    pieces,
    output_kg: outputKg,
    wastage_kg: round3(Math.max(rawKg - outputKg, 0)),
    yield_pct: rawKg > 0 ? round2((outputKg / rawKg) * 100) : 0,
    total_cost_inr: round2(rawCost + processing * pieces),
    lines,
  }
}

const round3 = (n: number) => Math.round(n * 1000) / 1000

export interface StockNeed {
  product: string
  length: number
  qty: number
}

/** Pieces an order takes out of stock (the sample kit = 3 x 16"). */
export function stockNeeds(order: OrderInput): StockNeed[] {
  const map = new Map<string, StockNeed>()
  const add = (product: string, length: number, qty: number) => {
    const k = `${product}|${length}`
    const cur = map.get(k)
    if (cur) cur.qty += qty
    else map.set(k, { product, length, qty })
  }
  for (const it of order.items) {
    const qty = Number(it.qty)
    if (it.product === 'catalog') continue // not tracked by hair stock codes
    if (it.product === SAMPLE_KIT.code) {
      add('straight_1b', 16, qty)
      add('wavy_1b', 16, qty)
      add('curly_1b', 16, qty)
    } else {
      add(it.product, Number(it.length), qty)
    }
  }
  return [...map.values()]
}

export function orderProfit(goodsUsd: number, fxInrPerUsd: number, costInr: number) {
  const revenue = round2(goodsUsd * fxInrPerUsd)
  return { revenue_inr: revenue, cost_inr: round2(costInr), profit_inr: round2(revenue - costInr) }
}

export function productLabel(code: string): string {
  return PRICE_LIST[code]?.label ?? code
}
