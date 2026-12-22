import type {
  TaxBracket,
  TaxJurisdictionConfig,
  FilingStatus,
  ProgressiveTaxResult,
  BracketSlice,
  CombinedTaxResult,
  SurtaxRule,
} from '../types'

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

export function applyProgressiveBrackets(
  taxableIncome: number,
  brackets: TaxBracket[],
): ProgressiveTaxResult {
  const income = Math.max(0, taxableIncome)
  const bracketBreakdown: BracketSlice[] = []
  let tax = 0
  let marginalRate = 0

  for (const bracket of brackets) {
    const taxableInBracket = Math.max(0, Math.min(income, bracket.upper) - bracket.lower)
    const taxInBracket = taxableInBracket * bracket.rate
    if (taxableInBracket > 0 || income >= bracket.lower) {
      bracketBreakdown.push({
        lower: bracket.lower,
        upper: bracket.upper === Infinity ? Infinity : bracket.upper,
        rate: bracket.rate,
        taxableInBracket: round2(taxableInBracket),
        taxInBracket: round2(taxInBracket),
      })
    }
    tax += taxInBracket
    if (income > bracket.lower) {
      marginalRate = bracket.rate
    }
  }

  const surtax = 0
  const totalTax = round2(tax + surtax)
  return {
    tax: totalTax,
    marginalRate,
    effectiveRate: income > 0 ? totalTax / income : 0,
    bracketBreakdown,
    surtax: 0,
    credit: 0,
  }
}

/** Basic personal amount after any income-tested reduction (federal Canada). */
export function basicPersonalAmount(config: TaxJurisdictionConfig, netIncome: number): number {
  const bpa = config.basicPersonalCredit
  if (!bpa) return 0
  const { amount, minimumAmount, phaseOutStart, phaseOutEnd } = bpa
  if (minimumAmount === undefined || phaseOutStart === undefined || phaseOutEnd === undefined || netIncome <= phaseOutStart) return amount
  if (netIncome >= phaseOutEnd) return minimumAmount
  return amount - ((amount - minimumAmount) * (netIncome - phaseOutStart)) / (phaseOutEnd - phaseOutStart)
}

/**
 * Taxable income below which the basic personal credit wipes out all tax.
 * Returns 0 when the jurisdiction has no credit. Assumes the credit offsets the
 * lowest brackets first, which holds because credit rate equals the first bracket rate.
 */
export function zeroTaxThreshold(config: TaxJurisdictionConfig, filingStatus: FilingStatus): number {
  const bpa = config.basicPersonalCredit
  if (!bpa || config.noIncomeTax) return 0
  let remaining = bpa.amount * bpa.creditRate
  let threshold = 0
  for (const bracket of getBracketsForStatus(config, filingStatus)) {
    const width = bracket.upper - bracket.lower
    const taxHere = width * bracket.rate
    if (remaining <= taxHere || !Number.isFinite(width)) return bracket.lower + remaining / bracket.rate
    remaining -= taxHere
    threshold = bracket.upper
  }
  return threshold
}

export function applySurtaxes(taxableIncome: number, surtaxes: SurtaxRule[] | undefined): number {
  if (!surtaxes?.length) return 0
  let total = 0
  for (const rule of surtaxes) {
    const excess = Math.max(0, taxableIncome - rule.threshold)
    total += excess * rule.rate
  }
  return round2(total)
}

export function getBracketsForStatus(
  config: TaxJurisdictionConfig,
  filingStatus: FilingStatus,
): TaxBracket[] {
  if (config.noIncomeTax) return []
  if (config.flatRate !== undefined) {
    return [{ lower: 0, upper: Infinity, rate: config.flatRate }]
  }
  if (config.bracketsByStatus?.[filingStatus]) {
    return config.bracketsByStatus[filingStatus]!
  }
  if (!config.brackets?.length) throw new Error(`Unsupported filing status ${filingStatus} for ${config.name}`)
  return config.brackets
}

export function computeJurisdictionTax(
  taxableIncome: number,
  config: TaxJurisdictionConfig,
  filingStatus: FilingStatus,
): ProgressiveTaxResult {
  if (config.noIncomeTax) {
    return {
      tax: 0,
      marginalRate: 0,
      effectiveRate: 0,
      bracketBreakdown: [],
      surtax: 0,
      credit: 0,
    }
  }

  const brackets = getBracketsForStatus(config, filingStatus)
  const base = applyProgressiveBrackets(taxableIncome, brackets)
  const surtax = applySurtaxes(taxableIncome, config.surtaxes)
  const beforeCredit = round2(base.tax + surtax)
  const credit = Math.min(beforeCredit, round2(basicPersonalAmount(config, taxableIncome) * (config.basicPersonalCredit?.creditRate ?? 0)))
  const tax = round2(beforeCredit - credit)
  let marginalRate = taxableIncome > zeroTaxThreshold(config, filingStatus) ? base.marginalRate : 0
  if (config.surtaxes) {
    for (const rule of config.surtaxes) {
      if (taxableIncome > rule.threshold) {
        marginalRate += rule.rate
      }
    }
  }
  return {
    tax,
    marginalRate,
    effectiveRate: taxableIncome > 0 ? tax / taxableIncome : 0,
    bracketBreakdown: base.bracketBreakdown,
    surtax,
    credit,
  }
}

/** Federal tax for a taxpayer in `regional`, after the federal basic personal credit and any regional abatement. */
export function computeFederalTaxFor(
  taxableIncome: number,
  federal: TaxJurisdictionConfig,
  regional: TaxJurisdictionConfig,
  filingStatus: FilingStatus,
): ProgressiveTaxResult & { abatement: number } {
  const result = computeJurisdictionTax(taxableIncome, federal, filingStatus)
  const rate = regional.federalAbatementRate ?? 0
  if (rate <= 0) return { ...result, abatement: 0 }
  const abatement = round2(result.tax * rate)
  return {
    ...result,
    tax: round2(result.tax - abatement),
    marginalRate: result.marginalRate * (1 - rate),
    effectiveRate: taxableIncome > 0 ? round2(result.tax - abatement) / taxableIncome : 0,
    abatement,
  }
}

export function computeCombinedTax(options: {
  grossIncome: number
  pretaxDeductions?: number
  useStandardDeduction?: boolean
  filingStatus: FilingStatus
  federal: TaxJurisdictionConfig
  regional: TaxJurisdictionConfig
}): CombinedTaxResult {
  const pretax = Math.max(0, options.pretaxDeductions ?? 0)
  const useStd = options.useStandardDeduction !== false
  const stdDeduction = useStd
    ? (options.federal.standardDeductionByStatus?.[options.filingStatus] ?? 0)
    : 0
  const taxableIncome = Math.max(0, options.grossIncome - pretax - stdDeduction)

  const federal = computeFederalTaxFor(taxableIncome, options.federal, options.regional, options.filingStatus)
  const regionalStandardDeduction = useStd ? (options.regional.standardDeductionByStatus?.[options.filingStatus] ?? 0) : 0
  const regionalTaxableIncome = Math.max(0, options.grossIncome - pretax - regionalStandardDeduction)
  const regional = computeJurisdictionTax(regionalTaxableIncome, options.regional, options.filingStatus)

  const totalTax = round2(federal.tax + regional.tax)
  const afterTaxIncome = round2(options.grossIncome - pretax - totalTax)

  return {
    taxableIncome: round2(taxableIncome),
    regionalTaxableIncome: round2(regionalTaxableIncome),
    regionalStandardDeduction,
    federalTax: federal.tax,
    regionalTax: regional.tax,
    totalTax,
    afterTaxIncome,
    effectiveRate: options.grossIncome > 0 ? totalTax / options.grossIncome : 0,
    marginalRate: federal.marginalRate + regional.marginalRate,
    federalBreakdown: federal.bracketBreakdown,
    regionalBreakdown: regional.bracketBreakdown,
    federalSurtax: federal.surtax,
    regionalSurtax: regional.surtax,
    federalCredit: federal.credit,
    regionalCredit: regional.credit,
    federalAbatement: federal.abatement,
    standardDeduction: stdDeduction,
    pretaxDeductions: pretax,
  }
}
