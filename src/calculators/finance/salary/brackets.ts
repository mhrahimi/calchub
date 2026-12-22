import { getFederalConfig, getRegionalConfig } from '@/tax/registry'
import { computeFederalTaxFor, computeJurisdictionTax, getBracketsForStatus, zeroTaxThreshold } from '@/tax/engine/progressiveTax'
import type { FilingStatus, TaxBracket, TaxCountry } from '@/tax/types'

export interface TaxRatePoint {
  gross: number
  federal: number
  regional: number
  total: number
}

export interface CombinedBracketRow {
  lower: number
  upper: number
  federalRate: number
  regionalRate: number
  combinedRate: number
  federalShare: number
  regionalShare: number
  incomeInBracket: number
  federalTaxInBracket: number
  regionalTaxInBracket: number
  taxInBracket: number
  cumulativeTax: number
  cumulativeEffective: number
  current: boolean
}

export interface TaxBracketAnalysis {
  rateCurve: TaxRatePoint[]
  marker: TaxRatePoint
  combinedBrackets: CombinedBracketRow[]
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000
}

function rateAt(brackets: TaxBracket[], taxable: number): number {
  if (brackets.length === 0 || taxable <= 0) return 0
  let rate = 0
  for (const bracket of brackets) {
    if (taxable > bracket.lower) rate = bracket.rate
  }
  return rate
}

function finiteUpper(brackets: TaxBracket[]): number {
  const caps = brackets
    .map((b) => b.upper)
    .filter((u) => Number.isFinite(u) && u !== Infinity) as number[]
  return caps.length ? caps[caps.length - 1]! : 0
}

function uniqueSorted(values: number[]): number[] {
  return [...new Set(values.map((v) => round2(Math.max(0, v))))].sort((a, b) => a - b)
}

/** Map a taxable threshold to the gross income that produces it. */
function grossForTaxable(taxable: number, pretax: number, standardDeduction: number): number {
  return round2(taxable + pretax + standardDeduction)
}

export function buildTaxBracketAnalysis(options: {
  country: TaxCountry
  jurisdictionId: string
  taxYear: number
  filingStatus: FilingStatus
  annualGross: number
  pretaxDeductions: number
  useStandardDeduction: boolean
}): TaxBracketAnalysis {
  const federalConfig = getFederalConfig(options.country, options.taxYear)
  const regionalConfig = getRegionalConfig(options.country, options.jurisdictionId, options.taxYear)
  const federalBrackets = getBracketsForStatus(federalConfig, options.filingStatus)
  const regionalBrackets = getBracketsForStatus(regionalConfig, options.filingStatus)
  const pretax = Math.max(0, options.pretaxDeductions)
  const fedStd = options.useStandardDeduction
    ? (federalConfig.standardDeductionByStatus?.[options.filingStatus] ?? 0)
    : 0
  const regStd = options.useStandardDeduction
    ? (regionalConfig.standardDeductionByStatus?.[options.filingStatus] ?? 0)
    : 0

  const taxableOf = (gross: number, std: number) => Math.max(0, gross - pretax - std)
  const abatement = regionalConfig.federalAbatementRate ?? 0
  const fedZero = zeroTaxThreshold(federalConfig, options.filingStatus)
  const regZero = zeroTaxThreshold(regionalConfig, options.filingStatus)
  const federalTaxAt = (taxable: number) =>
    taxable <= 0 ? 0 : computeFederalTaxFor(taxable, federalConfig, regionalConfig, options.filingStatus).tax
  const regionalTaxAt = (taxable: number) =>
    taxable <= 0 ? 0 : computeJurisdictionTax(taxable, regionalConfig, options.filingStatus).tax
  // Marginal rates: the basic personal credit makes the first dollars tax-free.
  const federalRateAt = (taxable: number) => (taxable <= fedZero ? 0 : rateAt(federalBrackets, taxable) * (1 - abatement))
  const regionalRateAt = (taxable: number) => (taxable <= regZero ? 0 : rateAt(regionalBrackets, taxable))

  const ratesAtGross = (gross: number): TaxRatePoint => {
    const fedTaxable = taxableOf(gross, fedStd)
    const regTaxable = taxableOf(gross, regStd)
    const federalTax = federalTaxAt(fedTaxable)
    const regionalTax = regionalTaxAt(regTaxable)
    const totalTax = federalTax + regionalTax
    if (gross <= 0) return { gross: 0, federal: 0, regional: 0, total: 0 }
    return {
      gross,
      federal: round4(federalTax / gross),
      regional: round4(regionalTax / gross),
      total: round4(totalTax / gross),
    }
  }

  const markerGross = Math.max(0, options.annualGross)
  const scaleMax = Math.max(
    markerGross * 1.35,
    grossForTaxable(finiteUpper(federalBrackets), pretax, fedStd) * 0.55 || 0,
    grossForTaxable(finiteUpper(regionalBrackets), pretax, regStd) * 0.55 || 0,
    80_000,
  )

  const transitionGrosses: number[] = [0, markerGross, scaleMax]
  if (fedZero > 0) transitionGrosses.push(grossForTaxable(fedZero, pretax, fedStd))
  if (regZero > 0) transitionGrosses.push(grossForTaxable(regZero, pretax, regStd))
  for (const bracket of federalBrackets) {
    transitionGrosses.push(grossForTaxable(bracket.lower, pretax, fedStd))
    if (Number.isFinite(bracket.upper)) {
      transitionGrosses.push(grossForTaxable(bracket.upper, pretax, fedStd))
    }
  }
  for (const bracket of regionalBrackets) {
    transitionGrosses.push(grossForTaxable(bracket.lower, pretax, regStd))
    if (Number.isFinite(bracket.upper)) {
      transitionGrosses.push(grossForTaxable(bracket.upper, pretax, regStd))
    }
  }

  const keyGrosses = uniqueSorted(transitionGrosses.filter((g) => g <= scaleMax * 1.001))
  const sampleStep = Math.max(2500, Math.round(scaleMax / 48 / 1000) * 1000)
  for (let g = sampleStep; g < scaleMax; g += sampleStep) keyGrosses.push(g)
  const sampleGrosses = uniqueSorted([...keyGrosses, scaleMax].filter((g) => g <= scaleMax))

  const rateCurve = sampleGrosses.map(ratesAtGross)
  const marker = ratesAtGross(markerGross)

  // Combined segments on a shared gross-income axis between rate-change events.
  const nextAfterSalary = (() => {
    const candidates = [
      ...federalBrackets.map((b) => grossForTaxable(b.upper, pretax, fedStd)),
      ...regionalBrackets.map((b) => grossForTaxable(b.upper, pretax, regStd)),
    ].filter((g) => Number.isFinite(g) && g > markerGross) as number[]
    return candidates.length ? Math.min(...candidates) : markerGross
  })()

  const bounds = uniqueSorted([
    0,
    ...(fedZero > 0 ? [grossForTaxable(fedZero, pretax, fedStd)] : []),
    ...(regZero > 0 ? [grossForTaxable(regZero, pretax, regStd)] : []),
    ...federalBrackets.flatMap((b) => [
      grossForTaxable(b.lower, pretax, fedStd),
      ...(Number.isFinite(b.upper) ? [grossForTaxable(b.upper as number, pretax, fedStd)] : []),
    ]),
    ...regionalBrackets.flatMap((b) => [
      grossForTaxable(b.lower, pretax, regStd),
      ...(Number.isFinite(b.upper) ? [grossForTaxable(b.upper as number, pretax, regStd)] : []),
    ]),
    markerGross,
    nextAfterSalary,
  ]).filter((g) => g <= Math.max(markerGross, nextAfterSalary))

  if (bounds[bounds.length - 1]! < markerGross) bounds.push(markerGross)
  if (!bounds.includes(0)) bounds.unshift(0)

  const combinedBrackets: CombinedBracketRow[] = []
  let cumulativeTax = 0

  for (let i = 0; i < bounds.length - 1; i++) {
    const lower = bounds[i]!
    const upper = bounds[i + 1]!
    if (upper <= lower) continue
    // Only rows the salary has entered (through the current bracket).
    if (lower >= markerGross) continue

    const probe = Math.min(upper - 0.01, lower + Math.max(1, (upper - lower) / 2))
    const federalRate = round4(federalRateAt(taxableOf(probe, fedStd)))
    const regionalRate = regionalRateAt(taxableOf(probe, regStd))
    const combinedRate = round4(federalRate + regionalRate)
    const federalShare = combinedRate > 0 ? round4(federalRate / combinedRate) : 0
    const regionalShare = combinedRate > 0 ? round4(regionalRate / combinedRate) : 0

    const segmentEnd = Math.min(markerGross, upper)
    const incomeInBracket = round2(Math.max(0, segmentEnd - lower))
    const federalTaxInBracket = round2(
      federalTaxAt(taxableOf(segmentEnd, fedStd)) -
        federalTaxAt(taxableOf(lower, fedStd)),
    )
    const regionalTaxInBracket = round2(
      regionalTaxAt(taxableOf(segmentEnd, regStd)) -
        regionalTaxAt(taxableOf(lower, regStd)),
    )
    const taxInBracket = round2(federalTaxInBracket + regionalTaxInBracket)
    cumulativeTax = round2(cumulativeTax + taxInBracket)
    const current = markerGross > lower && markerGross <= upper

    combinedBrackets.push({
      lower,
      upper: current && upper > markerGross ? Infinity : upper,
      federalRate,
      regionalRate,
      combinedRate,
      federalShare,
      regionalShare,
      incomeInBracket,
      federalTaxInBracket,
      regionalTaxInBracket,
      taxInBracket,
      cumulativeTax,
      cumulativeEffective: markerGross > 0 ? round4(cumulativeTax / markerGross) : 0,
      current,
    })
  }

  return { rateCurve, marker, combinedBrackets }
}
