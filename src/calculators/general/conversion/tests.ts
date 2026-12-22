import { describe, it, expect } from 'vitest'
import { calculateConversion } from './calculate'

describe('conversion', () => {
  it('converts temperature', () => {
    const r = calculateConversion({ value: 100, fromUnitId: 'c', toUnitId: 'f', category: 'temperature' })
    expect(r.outputValue).toBeCloseTo(212, 5)
  })
  it('converts mass', () => {
    const r = calculateConversion({ value: 1, fromUnitId: 'kg', toUnitId: 'lb', category: 'mass' })
    expect(r.outputValue).toBeCloseTo(2.20462, 3)
  })
  it('keeps decimal and binary data units distinct', () => {
    expect(calculateConversion({ value: 1, fromUnitId: 'gbyte', toUnitId: 'mbyte', category: 'dataStorage' }).outputValue).toBe(1000)
    expect(calculateConversion({ value: 1, fromUnitId: 'gb', toUnitId: 'mb', category: 'dataStorage' }).outputValue).toBe(1024)
  })
  it('converts common cooking, marine and medical units', () => {
    expect(calculateConversion({ value: 1, fromUnitId: 'cup', toUnitId: 'floz', category: 'volume' }).outputValue).toBeCloseTo(8, 9)
    expect(calculateConversion({ value: 1, fromUnitId: 'qt', toUnitId: 'cup', category: 'volume' }).outputValue).toBeCloseTo(4, 9)
    expect(calculateConversion({ value: 1, fromUnitId: 'knot', toUnitId: 'kph', category: 'speed' }).outputValue).toBeCloseTo(1.852, 9)
    expect(calculateConversion({ value: 1, fromUnitId: 'atm', toUnitId: 'mmhg', category: 'pressure' }).outputValue).toBeCloseTo(760, 2)
    expect(calculateConversion({ value: 1, fromUnitId: 'mi2', toUnitId: 'acre', category: 'area' }).outputValue).toBeCloseTo(640, 6)
  })
})
