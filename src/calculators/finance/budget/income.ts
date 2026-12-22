import { calculateIncomeTax } from '@/calculators/tax/incomeTax/calculate'
import { TAX_CONFIG_VERSION } from '@/tax/registry'
import { computePayroll, computeUsPayroll, payrollWages, PAYROLL_SOURCES } from '@/tax/engine/payroll'
import type { BudgetIncome, BudgetTaxProfile, EarnerId, IncomeLineResult } from './types'
import { deductionPeriodsPerYear, incomeAnnual } from './periods'

export interface HouseholdIncomeResult {
  lines: IncomeLineResult[]
  federalTax: number
  regionalTax: number
  payrollTax: number
  payrollLabels: { label: string; amount: number }[]
  marginalRate: number | null
  taxConfigVersion?: string
  coverage?: { included: string[]; excluded: string[]; sources: string[] }
}

export function round2(n: number): number {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/** Split a total across weights in whole cents. The last share absorbs rounding, so shares always sum to the total. */
export function allocate(total: number, weights: number[]): number[] {
  if (weights.length === 0) return []
  const sum = weights.reduce((a, b) => a + b, 0)
  const out: number[] = []
  let used = 0
  weights.forEach((weight, index) => {
    if (index === weights.length - 1) {
      out.push(round2(total - used))
      return
    }
    const share = round2(sum > 0 ? (total * weight) / sum : total / weights.length)
    out.push(share)
    used = round2(used + share)
  })
  return out
}

export function grossBreakdown(income: BudgetIncome) {
  const gross = round2(incomeAnnual(income))
  const retirement = round2(gross * ((income.retirementPercent ?? 0) / 100))
  const benefits = round2((income.benefitDeductions ?? 0) * deductionPeriodsPerYear(income))
  const cap = gross * ((income.matchCapPercent ?? 0) / 100)
  const match = round2(Math.min(retirement, cap) * ((income.matchPercent ?? 0) / 100))
  return { gross, retirement, benefits, match }
}

interface EarnerGroup {
  earner: EarnerId
  incomes: BudgetIncome[]
  gross: number
  retirement: number
  benefits: number
}

function addLabel(map: Map<string, number>, label: string, amount: number) {
  map.set(label, round2((map.get(label) ?? 0) + amount))
}

/**
 * Take-home for every income in the budget. Take-home entries pass through unchanged. Gross entries are taxed
 * with the shared 2026 income-tax and payroll engines. A US married-filing-jointly household files one return;
 * every other household files one return per earner.
 */
export function computeHouseholdIncome(incomes: BudgetIncome[], profile?: BudgetTaxProfile): HouseholdIncomeResult {
  const lines = new Map<string, IncomeLineResult>()
  const grossIncomes = incomes.filter((income) => income.basis === 'gross')

  for (const income of incomes) {
    if (income.basis === 'gross') continue
    const amount = round2(incomeAnnual(income))
    lines.set(income.id, {
      id: income.id,
      label: income.label,
      basis: 'takehome',
      annualGross: null,
      incomeTax: 0,
      payrollTax: 0,
      retirement: 0,
      benefits: 0,
      match: 0,
      takeHome: amount,
      effectiveRate: null,
    })
  }

  let federalTax = 0
  let regionalTax = 0
  let payrollTax = 0
  let marginalRate: number | null = null
  let coverage: HouseholdIncomeResult['coverage']
  const payrollLabels = new Map<string, number>()

  if (grossIncomes.length > 0) {
    if (!profile) throw new Error('Choose a country and state or province to estimate take-home pay')
    const groups = new Map<EarnerId, EarnerGroup>()
    for (const income of grossIncomes) {
      const earner = income.earner ?? 'you'
      const group = groups.get(earner) ?? { earner, incomes: [], gross: 0, retirement: 0, benefits: 0 }
      const parts = grossBreakdown(income)
      group.incomes.push(income)
      group.gross = round2(group.gross + parts.gross)
      group.retirement = round2(group.retirement + parts.retirement)
      group.benefits = round2(group.benefits + parts.benefits)
      groups.set(earner, group)
    }
    const earners = [...groups.values()]
    const joint = profile.country === 'US' && profile.filingStatus === 'married_joint'
    const returns = joint ? [earners] : earners.map((earner) => [earner])

    const taxByEarner = new Map<EarnerId, number>()
    let highestGross = -1
    for (const members of returns) {
      const gross = round2(members.reduce((sum, member) => sum + member.gross, 0))
      const pretax = round2(members.reduce((sum, member) => sum + member.retirement + member.benefits, 0))
      const result = calculateIncomeTax({
        country: profile.country,
        jurisdictionId: profile.jurisdictionId,
        taxYear: profile.taxYear,
        grossIncome: gross,
        pretaxDeductions: pretax,
        filingStatus: profile.filingStatus,
        useStandardDeduction: profile.country === 'US',
      })
      federalTax = round2(federalTax + result.federalTax)
      regionalTax = round2(regionalTax + result.regionalTax)
      if (gross > highestGross) {
        highestGross = gross
        marginalRate = result.marginalRate
        coverage = { included: result.coverage.included, excluded: result.coverage.excluded, sources: result.coverage.sources }
      }
      const shares = allocate(
        result.totalTax,
        members.map((member) => Math.max(0, member.gross - member.retirement - member.benefits)),
      )
      members.forEach((member, index) => taxByEarner.set(member.earner, shares[index]))
    }

    const payrollByEarner = new Map<EarnerId, number>()
    const wagesByEarner = new Map<EarnerId, number>()
    for (const group of earners) {
      const wages = payrollWages(profile.country, group.gross, group.benefits)
      wagesByEarner.set(group.earner, wages)
      const payroll = computePayroll(profile.country, wages, {
        filingStatus: profile.filingStatus,
        jurisdictionId: profile.jurisdictionId,
      })
      const total = payroll.total
      for (const item of payroll.labels) addLabel(payrollLabels, item.label, item.amount)
      payrollByEarner.set(group.earner, total)
    }
    if (joint && earners.length > 1) {
      // Additional Medicare tax applies to the household's combined wages, not to each earner on their own.
      const combinedWages = [...wagesByEarner.values()].reduce((a, b) => a + b, 0)
      const householdTax = computeUsPayroll(combinedWages, profile.filingStatus).additionalMedicare ?? 0
      const counted = [...wagesByEarner.values()].reduce(
        (sum, wages) => sum + (computeUsPayroll(wages, profile.filingStatus).additionalMedicare ?? 0),
        0,
      )
      const correction = round2(householdTax - counted)
      if (Math.abs(correction) > 0.004) {
        addLabel(payrollLabels, 'Additional Medicare', correction)
        const shares = allocate(correction, earners.map((group) => wagesByEarner.get(group.earner) ?? 0))
        earners.forEach((group, index) => payrollByEarner.set(group.earner, round2((payrollByEarner.get(group.earner) ?? 0) + shares[index])))
      }
    }

    for (const group of earners) {
      const earnerTax = taxByEarner.get(group.earner) ?? 0
      const earnerPayroll = payrollByEarner.get(group.earner) ?? 0
      const weights = group.incomes.map((income) => grossBreakdown(income).gross)
      const taxes = allocate(earnerTax, weights)
      const payrolls = allocate(earnerPayroll, weights)
      group.incomes.forEach((income, index) => {
        const parts = grossBreakdown(income)
        const takeHome = round2(parts.gross - parts.retirement - parts.benefits - taxes[index] - payrolls[index])
        lines.set(income.id, {
          id: income.id,
          label: income.label,
          basis: 'gross',
          annualGross: parts.gross,
          incomeTax: taxes[index],
          payrollTax: payrolls[index],
          retirement: parts.retirement,
          benefits: parts.benefits,
          match: parts.match,
          takeHome,
          effectiveRate: parts.gross > 0 ? (taxes[index] + payrolls[index]) / parts.gross : 0,
        })
      })
      payrollTax = round2(payrollTax + earnerPayroll)
    }
  }

  const ordered = incomes.map((income) => lines.get(income.id)!).filter(Boolean)
  return {
    lines: ordered,
    federalTax,
    regionalTax,
    payrollTax,
    payrollLabels: [...payrollLabels].map(([label, amount]) => ({ label, amount })).filter((item) => item.amount > 0.004),
    marginalRate,
    taxConfigVersion: grossIncomes.length > 0 ? TAX_CONFIG_VERSION : undefined,
    coverage: coverage ? { ...coverage, sources: [...coverage.sources, ...(profile?.country === 'CA' ? PAYROLL_SOURCES : [])] } : undefined,
  }
}
