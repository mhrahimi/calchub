import { describe, it, expect } from 'vitest'
import { calculateFractionsPercentage } from './calculate'

describe('fractionsPercentage', () => {
  it('adds fractions', () => {
    const r = calculateFractionsPercentage({
      mode: 'fraction',
      fractionOperation: 'add',
      fractionA: '1/2',
      fractionB: '1/3',
    })
    expect(r.improper).toBe('5/6')
  })
  it('computes percent change', () => {
    const r = calculateFractionsPercentage({
      mode: 'percentage',
      percentageMode: 'percentChange',
      oldValue: 100,
      newValue: 125,
    })
    expect(r.decimal).toBe(25)
  })
  it('avoids binary floating-point artifacts in percentages', () => {
    const r = calculateFractionsPercentage({ mode: 'percentage', percentageMode: 'percentOf', percentValue: 15, baseValue: 0.2 })
    expect(r.primary).toBe('0.03')
    const w = calculateFractionsPercentage({ mode: 'percentage', percentageMode: 'whatPercent', percentValue: 1, baseValue: 3 })
    expect(w.primary).toBe('33.3333333333%')
  })
  it('uses the absolute old value for percent change from a negative base', () => {
    const r = calculateFractionsPercentage({ mode: 'percentage', percentageMode: 'percentChange', oldValue: -10, newValue: -5 })
    expect(r.decimal).toBe(50)
  })
})
