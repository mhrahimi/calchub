/**
 * Complementary error function, accurate to about 1e-15 relative error.
 * Series for small arguments, continued fraction for the tail.
 */
function erfc(x: number): number {
  if (Number.isNaN(x)) return NaN
  if (x < 0) return 2 - erfc(-x)
  if (x === 0) return 1
  if (x > 27) return 0
  if (x < 2.5) {
    // erf(x) = 2/sqrt(pi) * exp(-x^2) * sum_{n>=0} 2^n x^(2n+1) / (2n+1)!!  (all terms positive)
    let term = x
    let sum = x
    for (let n = 1; n < 200; n++) {
      term *= (2 * x * x) / (2 * n + 1)
      sum += term
      if (term < sum * 1e-17) break
    }
    return 1 - (2 / Math.sqrt(Math.PI)) * Math.exp(-x * x) * sum
  }
  // erfc(x) = exp(-x^2)/sqrt(pi) * 1/(x + (1/2)/(x + 1/(x + (3/2)/(x + ...))))
  let fraction = x
  for (let k = 120; k >= 1; k--) fraction = x + (k / 2) / fraction
  return Math.exp(-x * x) / (Math.sqrt(Math.PI) * fraction)
}

/** Standard normal CDF. Lower-tail values stay accurate far into the tail. */
export function normalCDF(z: number): number {
  return 0.5 * erfc(-z / Math.SQRT2)
}

/** Inverse normal CDF: rational approximation refined with one Halley step against the accurate CDF. */
export function normalQuantile(p: number): number {
  const x = normalQuantileApprox(p)
  const e = normalCDF(x) - p
  const u = e * Math.sqrt(2 * Math.PI) * Math.exp((x * x) / 2)
  const refined = x - u / (1 + (x * u) / 2)
  return Number.isFinite(refined) ? refined : x
}

function normalQuantileApprox(p: number): number {
  if (p <= 0 || p >= 1) throw new Error('Probability must be between 0 and 1')
  const a = [
    -3.969683028665376e1, 2.209460984245205e2, -2.759285104469687e2,
    1.383577518672690e2, -3.066479806614716e1, 2.506628277459239e0,
  ]
  const b = [
    -5.447609879822406e1, 1.615858368580409e2, -1.556989798598866e2,
    6.680131188771972e1, -1.328068155288572e1,
  ]
  const c = [
    -7.784894002430293e-3, -3.223964580411365e-1, -2.400758277161838e0,
    -2.549732539343734e0, 4.374664141464968e0, 2.938163982698783e0,
  ]
  const d = [
    7.784695709041462e-3, 3.224671290700397e-1, 2.445134137142996e0,
    3.754408661907416e0,
  ]
  const pLow = 0.02425
  const pHigh = 1 - pLow
  let q: number
  let r: number
  if (p < pLow) {
    q = Math.sqrt(-2 * Math.log(p))
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
      ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
  }
  if (p <= pHigh) {
    q = p - 0.5
    r = q * q
    return (
      ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) /
      (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1)
    )
  }
  q = Math.sqrt(-2 * Math.log(1 - p))
  return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) /
    ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1)
}

function logGamma(z: number): number {
  const g = 7
  const c = [
    0.99999999999980993, 676.5203681218851, -1259.1392167224028,
    771.32342877765313, -176.61502916214059, 12.507343278686905,
    -0.13857109526572012, 9.9843695780195716e-6, 1.5056327351493116e-7,
  ]
  if (z < 0.5) return Math.log(Math.PI / Math.sin(Math.PI * z)) - logGamma(1 - z)
  z -= 1
  let x = c[0]
  for (let i = 1; i < g + 2; i++) x += c[i] / (z + i)
  const t = z + g + 0.5
  return 0.5 * Math.log(2 * Math.PI) + (z + 0.5) * Math.log(t) - t + Math.log(x)
}

function betacf(a: number, b: number, x: number): number {
  // Modified Lentz continued fraction for the incomplete beta (Numerical Recipes).
  const maxIter = 1000
  const eps = 1e-15
  const fpmin = 1e-30
  const qab = a + b
  const qap = a + 1
  const qam = a - 1
  let c = 1
  let d = 1 - (qab * x) / qap
  if (Math.abs(d) < fpmin) d = fpmin
  d = 1 / d
  let h = d
  for (let m = 1; m <= maxIter; m++) {
    const m2 = 2 * m
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2))
    d = 1 + aa * d
    if (Math.abs(d) < fpmin) d = fpmin
    c = 1 + aa / c
    if (Math.abs(c) < fpmin) c = fpmin
    d = 1 / d
    h *= d * c
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2))
    d = 1 + aa * d
    if (Math.abs(d) < fpmin) d = fpmin
    c = 1 + aa / c
    if (Math.abs(c) < fpmin) c = fpmin
    d = 1 / d
    const del = d * c
    h *= del
    if (Math.abs(del - 1) < eps) break
  }
  return h
}

function betainc(a: number, b: number, x: number): number {
  if (x <= 0) return 0
  if (x >= 1) return 1
  const lnBeta = logGamma(a) + logGamma(b) - logGamma(a + b)
  const front = Math.exp(Math.log(x) * a + Math.log(1 - x) * b - lnBeta) / a
  if (x < (a + 1) / (a + b + 2)) return front * betacf(a, b, x)
  return 1 - (Math.exp(Math.log(1 - x) * b + Math.log(x) * a - lnBeta) / b) * betacf(b, a, 1 - x)
}

export function studentTPdf(t: number, df: number): number {
  const logC = logGamma((df + 1) / 2) - logGamma(df / 2) - 0.5 * Math.log(df * Math.PI)
  return Math.exp(logC - ((df + 1) / 2) * Math.log(1 + (t * t) / df))
}

export function studentTCDF(t: number, df: number): number {
  const x = df / (df + t * t)
  const a = df / 2
  const b = 0.5
  const ib = betainc(a, b, x)
  return t >= 0 ? 1 - 0.5 * ib : 0.5 * ib
}

export function studentTQuantile(p: number, df: number): number {
  if (p <= 0 || p >= 1) throw new Error('Probability must be between 0 and 1')
  if (!(df > 0)) throw new Error('Degrees of freedom must be positive')
  if (Math.abs(p - 0.5) < 1e-15) return 0
  // Use upper-tail search + symmetry for a clean positive bracket.
  if (p < 0.5) return -studentTQuantile(1 - p, df)

  let lo = 0
  let hi = 1
  while (studentTCDF(hi, df) < p) {
    lo = hi
    hi *= 2
    if (hi > 1e12) throw new Error('studentTQuantile failed to bracket the probability')
  }
  for (let i = 0; i < 100; i++) {
    const mid = (lo + hi) / 2
    if (studentTCDF(mid, df) < p) lo = mid
    else hi = mid
  }
  return (lo + hi) / 2
}

/** Tail probabilities use the lower tail of the symmetric CDF so tiny p-values do not cancel to zero. */
export function twoSidedPValue(cdf: (stat: number) => number, stat: number): number {
  return Math.min(1, 2 * cdf(-Math.abs(stat)))
}

export function oneSidedPValue(cdf: (stat: number) => number, stat: number, tail: 'lower' | 'upper'): number {
  return tail === 'lower' ? cdf(stat) : cdf(-stat)
}
