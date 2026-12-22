import { describe, it, expect } from 'vitest'
import { normalCDF, normalQuantile, oneSidedPValue, studentTCDF, studentTQuantile, twoSidedPValue } from './distributions'

/** Reference values from high-precision tables (scipy.stats / R). */
describe('distribution accuracy', () => {
  it('keeps the normal tail accurate to many digits', () => {
    const reference: Array<[number, number]> = [
      [1.96, 0.04999579029644087],
      [3, 0.0026997960632601866],
      [4, 6.334248366623996e-5],
      [5, 5.733031437583878e-7],
      [6, 1.973175290075e-9],
    ]
    for (const [z, p] of reference) {
      expect(Math.abs(twoSidedPValue(normalCDF, z) / p - 1)).toBeLessThan(1e-9)
    }
    expect(Math.abs(oneSidedPValue(normalCDF, 5, 'upper') / 2.866515718791939e-7 - 1)).toBeLessThan(1e-9)
    expect(normalCDF(1)).toBeCloseTo(0.8413447460685429, 12)
    expect(normalCDF(-1) + normalCDF(1)).toBeCloseTo(1, 14)
  })

  it('computes Student t tails and quantiles precisely', () => {
    expect(twoSidedPValue((x) => studentTCDF(x, 10), 2.228138851986274)).toBeCloseTo(0.05, 10)
    expect(twoSidedPValue((x) => studentTCDF(x, 1), 12.706204736432095)).toBeCloseTo(0.05, 9)
    expect(studentTQuantile(0.975, 10)).toBeCloseTo(2.2281388519649385, 8)
    expect(normalQuantile(0.975)).toBeCloseTo(1.959963984540054, 11)
  })
})
