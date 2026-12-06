import { describe, expect, it } from 'vitest'
import { DEFAULT_STAGES, cleanLog, nextOrderNumber, orderProgress, parseStages, rejectRate } from './index'

describe('production', () => {
  it('parses stages, dropping blanks and repeats', () => {
    expect(parseStages('Sorting, washing\nWefting,,Washing')).toEqual(['Sorting', 'washing', 'Wefting'])
    expect(parseStages('')).toEqual(DEFAULT_STAGES)
    expect(parseStages(['A', 3, 'B'])).toEqual(['A', 'B'])
  })

  it('numbers orders after the highest one', () => {
    expect(nextOrderNumber([])).toBe('MO-0001')
    expect(nextOrderNumber(['MO-0002', 'MO-0010', 'X-99', null])).toBe('MO-0011')
  })

  it('counts finished pieces from the last stage, and output per worker', () => {
    const stages = ['Wefting', 'Quality check']
    const p = orderProgress(stages, [
      { stage: 'Wefting', worker: 'Ravi', qty_good: 40, qty_rejected: 2, qc: null, created_at: '1' },
      { stage: 'Wefting', worker: 'Meena', qty_good: 60, qty_rejected: 0, qc: null, created_at: '2' },
      { stage: 'Quality check', worker: 'Meena', qty_good: 95, qty_rejected: 5, qc: 'pass', created_at: '3' },
    ])
    expect(p.done).toBe(95)
    expect(p.rejected).toBe(7)
    expect(p.byStage).toEqual([
      { stage: 'Wefting', good: 100, rejected: 2 },
      { stage: 'Quality check', good: 95, rejected: 5 },
    ])
    expect(p.byWorker[0]).toEqual({ worker: 'Meena', good: 155, rejected: 5, entries: 2 })
    expect(p.qc).toEqual({ pass: 1, fail: 0 })
    expect(rejectRate(95, 5)).toBe(5)
    expect(rejectRate(0, 0)).toBe(0)
  })

  it('checks a work entry', () => {
    const stages = ['Make', 'Pack']
    expect(cleanLog({ stage: 'Other', qty_good: 1 }, stages)).toMatch(/stages/)
    expect(cleanLog({ stage: 'Make', qty_good: -1 }, stages)).toMatch(/negative/)
    expect(cleanLog({ stage: 'Make' }, stages)).toMatch(/Enter/)
    expect(cleanLog({ stage: 'Pack', qty_good: '10', worker: ' Ravi ', qc: 'pass' }, stages)).toEqual({
      stage: 'Pack', worker: 'Ravi', qty_good: 10, qty_rejected: 0, qc: 'pass', note: null,
    })
  })
})
