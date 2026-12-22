import type { SavedCalculation } from '@/calculators/types'
import type { AmortizationInput, AmortizationResult } from '@/calculators/finance/amortization/types'
import { defaultInvestment, newExpense, newIncome } from '@/calculators/finance/budget/defaults'
import { deductionPeriodsPerYear, incomeAnnual } from '@/calculators/finance/budget/periods'
import type {
  BudgetExpense,
  BudgetIncome,
  BudgetInput,
  BudgetInvestment,
  BudgetLoan,
  BudgetPeriod,
  BudgetTaxProfile,
} from '@/calculators/finance/budget/types'
import type { CompoundInterestInput } from '@/calculators/finance/compoundInterest/types'
import type { InvestmentInput, InvestmentResult } from '@/calculators/finance/investment/types'
import type { LoanInput, LoanResult } from '@/calculators/finance/loan/types'
import type { MortgageInput, MortgageResult } from '@/calculators/finance/mortgage/types'
import type { SalaryInput, SalaryResult } from '@/calculators/finance/salary/types'
import { defaultJurisdictionId } from '@/tax/guessJurisdiction'
import type { FilingStatus } from '@/tax/types'
import { periodsPerYear } from '@/utils/annuity'
import { formatCurrency } from '@/utils/currency'

export type ImportKind = 'income' | 'mortgage' | 'investment'

export const IMPORT_SOURCES: Record<ImportKind, string[]> = {
  income: ['salary'],
  mortgage: ['mortgage', 'amortization', 'loan'],
  investment: ['investment', 'compound-interest'],
}

const CALCULATOR_NAMES: Record<string, string> = {
  salary: 'Salary',
  mortgage: 'Mortgage',
  amortization: 'Amortization',
  loan: 'Loan',
  investment: 'Investment',
  'compound-interest': 'Compound Interest',
}

export interface ImportCandidate {
  id: string
  name: string
  calculatorId: string
  calculatorName: string
  savedAt: string
  /** A key figure, such as the yearly salary or the monthly payment. */
  summary: string
  /** Set when this saved calculation cannot be used, with the reason. */
  unavailable?: string
  note?: string
}

const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100
const num = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback)
const isObject = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value))
}

function horizon(years: number) {
  return clamp(Math.round(years) || 1, 1, 60)
}

// ---------- Salary ----------

const SALARY_PERIODS: Record<string, BudgetPeriod> = {
  annual: 'yearly',
  monthly: 'monthly',
  'semi-monthly': 'semimonthly',
  biweekly: 'biweekly',
  weekly: 'weekly',
  hourly: 'hourly',
}

export function salaryToIncome(record: SavedCalculation, label?: string): { income: BudgetIncome; tax: BudgetTaxProfile } {
  const input = record.inputs as SalaryInput
  const result = isObject(record.results) ? (record.results as unknown as SalaryResult) : undefined
  const country = input.country === 'CA' ? 'CA' : 'US'
  const hoursPerWeek = input.hoursPerWeek ?? 40
  let period = SALARY_PERIODS[input.fromFrequency]
  let amount = num(input.amount)
  if (!period) {
    // Daily pay has no budget period; use the yearly gross instead.
    period = 'yearly'
    amount = num(result?.annualGross, amount * 5 * (input.weeksPerYear ?? 52))
  }
  const income = newIncome({
    label: label ?? (record.name || 'Salary'),
    amount: round2(amount),
    period,
    basis: 'gross',
    ...(period === 'hourly' ? { hoursPerWeek } : {}),
    sourceName: record.name,
  })
  const annualGross = incomeAnnual(income)
  const retirement = Math.max(0, num(input.pretaxRetirement))
  const deductions = Math.max(0, num(input.pretaxDeductions))
  if (annualGross > 0 && retirement > 0) income.retirementPercent = Math.round((retirement / annualGross) * 10000) / 100
  if (deductions > 0) income.benefitDeductions = round2(deductions / deductionPeriodsPerYear(income))

  const filing = input.filingStatus as FilingStatus | undefined
  return {
    income,
    tax: {
      country,
      jurisdictionId: input.jurisdictionId || defaultJurisdictionId(country),
      filingStatus: filing ?? 'single',
      taxYear: input.taxYear ?? 2026,
    },
  }
}

/** Adds an imported income. A single untouched blank income is replaced instead. */
export function addImportedIncome(input: BudgetInput, imported: { income: BudgetIncome; tax: BudgetTaxProfile }): BudgetInput {
  const [only] = input.incomes
  const blank = input.incomes.length === 1 && only.amount === 0
  const incomes = blank
    ? [{ ...imported.income, label: only.label.trim() && only.label !== 'Paycheck' ? only.label : imported.income.label }]
    : input.incomes.length < 12
      ? [...input.incomes, imported.income]
      : input.incomes
  // Keep tax settings the household already chose for other gross incomes.
  const otherGross = input.incomes.some((income) => income.basis === 'gross' && income.amount > 0 && !(blank && income.id === only.id))
  return { ...input, incomes, tax: otherGross && input.tax ? input.tax : imported.tax }
}

// ---------- Mortgage, amortization and loan ----------

export interface MortgageImport {
  /** Monthly amount for the housing line, including taxes and insurance when they were part of the saved calculation. */
  monthlyPayment: number
  loan?: BudgetLoan
  category: BudgetExpense['category']
  label: string
  note?: string
}

function startFrom(date: string | undefined, fallback: Date) {
  if (date) {
    const parsed = new Date(date.length === 10 ? `${date}T00:00:00Z` : date)
    if (!Number.isNaN(parsed.getTime())) return { startYear: parsed.getUTCFullYear(), startMonth: parsed.getUTCMonth() + 1 }
  }
  return { startYear: fallback.getFullYear(), startMonth: fallback.getMonth() + 1 }
}

interface ScheduleRow {
  date?: string
  balance: number
  event?: string
}

/**
 * Balance owed at the start of the budget month, read from the saved payment schedule.
 * Returns null when the saved calculation has no dated schedule.
 */
function balanceAtMonth(results: unknown, asOf: Date, principal: number): number | null {
  if (!isObject(results) || !Array.isArray(results.schedule)) return null
  const rows = (results.schedule as ScheduleRow[]).filter((row) => row && typeof row.balance === 'number' && typeof row.date === 'string' && (row.event == null || row.event === 'payment' || row.event === 'extra'))
  if (rows.length === 0) return null
  const monthStart = Date.UTC(asOf.getFullYear(), asOf.getMonth(), 1)
  let balance = principal
  for (const row of rows) {
    const date = Date.parse(row.date!.length === 10 ? `${row.date}T00:00:00Z` : row.date!)
    if (Number.isNaN(date) || date >= monthStart) break
    balance = row.balance
  }
  return round2(Math.max(0, balance))
}

export function mortgageFromSaved(record: SavedCalculation, now = new Date()): MortgageImport {
  const savedAt = record.createdAt ? new Date(record.createdAt) : now
  const fallbackStart = Number.isNaN(savedAt.getTime()) ? now : savedAt
  const notes: string[] = []

  if (record.calculatorId === 'mortgage') {
    const input = record.inputs as MortgageInput
    const result = isObject(record.results) ? (record.results as unknown as Partial<MortgageResult>) : {}
    const down = input.downPaymentIsPercent ? (input.homePrice * input.downPayment) / 100 : input.downPayment
    const loanAmount = num(result.loanAmount, Math.max(0, input.homePrice - down))
    const principalAndInterest = num(result.principalAndInterest)
    const total = input.includeTaxesAndCosts ? num(result.totalMonthlyHousing, principalAndInterest) : principalAndInterest
    const escrow = input.includeTaxesAndCosts ? Math.max(0, round2(total - principalAndInterest)) : 0
    const legacyFrequency = input.extraFrequency ?? 'every'
    const legacy = num(input.extraPayment)
    const monthlyExtra = input.monthlyExtraPayment != null ? num(input.monthlyExtraPayment) : legacyFrequency === 'every' ? legacy : 0
    const yearlyExtra = input.yearlyExtraPayment != null ? num(input.yearlyExtraPayment) : legacyFrequency === 'yearly' ? legacy : 0
    const extras = input.includeExtraPayments ? monthlyExtra + yearlyExtra / 12 : 0
    if (input.includeExtraPayments && (input.oneTimeExtraPayments ?? []).some((extra) => extra.amount > 0 && (extra.year > now.getFullYear() || (extra.year === now.getFullYear() && extra.month >= now.getMonth() + 1)))) {
      notes.push('Upcoming one-time extra payments in the saved mortgage are not included.')
    }
    const termYears = num(input.termYears) + num(input.termMonths) / 12
    const currentBalance = balanceAtMonth(record.results, now, loanAmount)
    // A loan whose first payment is this month or later follows its original terms exactly.
    const startsLater = Boolean(input.startYear && input.startMonth) && input.startYear! * 12 + input.startMonth! >= now.getFullYear() * 12 + now.getMonth() + 1
    const balance = startsLater ? null : currentBalance
    const loan: BudgetLoan = {
      basis: balance == null ? 'original' : 'statement',
      country: input.country === 'CA' ? 'CA' : 'US',
      rate: num(input.interestRate),
      ...(balance == null ? {} : { balance }),
      loanAmount: round2(loanAmount),
      termYears: clamp(Math.round(termYears * 100) / 100, 1, 50),
      ...(input.startYear && input.startMonth ? { startYear: input.startYear, startMonth: input.startMonth } : startFrom(undefined, fallbackStart)),
      homeValue: round2(num(input.homePrice)),
      appreciation: 3,
      extraMonthly: round2(extras),
      escrowIncluded: escrow > 0,
      escrow,
      sourceName: record.name,
    }
    if (currentBalance === 0) {
      return {
        monthlyPayment: round2(total || principalAndInterest),
        category: 'housing',
        label: 'Mortgage',
        note: 'The saved mortgage is already paid off by this month, so it was added as a housing payment without loan details.',
      }
    }
    return {
      monthlyPayment: round2(total || principalAndInterest),
      category: 'housing',
      label: 'Mortgage',
      loan,
      ...(notes.length ? { note: notes.join(' ') } : {}),
    }
  }

  if (record.calculatorId === 'amortization' || (record.inputs as LoanInput).mode !== 'auto') {
    const isAmortization = record.calculatorId === 'amortization'
    const input = record.inputs as AmortizationInput & LoanInput
    const result = isObject(record.results) ? (record.results as unknown as Partial<AmortizationResult & LoanResult>) : {}
    const ppy = periodsPerYear(input.paymentFrequency || 'monthly')
    const termYears = input.termUnit === 'months' ? input.term / 12 : input.term
    const principal = isAmortization ? num(input.principal) : num(result.financedAmount, num(input.loanAmount))
    let extraMonthly = 0
    if (isAmortization) {
      const extra = num(input.extraPayment)
      const frequency = input.extraFrequency ?? 'every'
      extraMonthly = extra <= 0 ? 0 : frequency === 'yearly' ? extra / 12 : frequency === 'once' ? 0 : (extra * ppy) / 12
      if (frequency === 'once' && extra > 0) notes.push('The one-time extra payment in the saved calculation is not included.')
    } else if (num(input.balloon) > 0) {
      notes.push('The balloon payment in the saved loan is not included.')
    }
    const balance = balanceAtMonth(record.results, now, principal)
    if (balance === 0) {
      return {
        monthlyPayment: round2((num(result.payment) * ppy) / 12),
        category: 'housing',
        label: 'Mortgage',
        note: 'The saved loan is already paid off by this month, so it was added as a housing payment without loan details.',
      }
    }
    // These calculators use the nominal rate divided by the number of payments, which is the US monthly convention.
    const loan: BudgetLoan = {
      basis: balance == null ? 'original' : 'statement',
      country: 'US',
      rate: num(input.interestRate),
      ...(balance == null ? {} : { balance }),
      loanAmount: round2(principal),
      termYears: clamp(Math.round(termYears * 100) / 100, 1, 50),
      ...(isAmortization ? startFrom(input.startDate, fallbackStart) : startFrom(undefined, fallbackStart)),
      extraMonthly: round2(extraMonthly),
      escrowIncluded: false,
      escrow: 0,
      sourceName: record.name,
    }
    return {
      monthlyPayment: round2((num(result.payment) * ppy) / 12),
      category: 'housing',
      label: 'Mortgage',
      loan,
      ...(notes.length ? { note: notes.join(' ') } : {}),
    }
  }

  const input = record.inputs as LoanInput
  const result = isObject(record.results) ? (record.results as unknown as Partial<LoanResult>) : {}
  const ppy = periodsPerYear(input.paymentFrequency || 'monthly')
  return {
    monthlyPayment: round2((num(result.payment) * ppy) / 12),
    category: 'transport',
    label: 'Car loan',
    note: 'This was saved as an auto loan, so it was added as a car payment without mortgage details.',
  }
}

/**
 * Puts an imported mortgage on a housing line. It reuses the target line, then an existing mortgage line,
 * and adds a new line when neither exists. Only one line can carry loan details.
 */
export function applyMortgageImport(input: BudgetInput, imported: MortgageImport, targetId?: string): BudgetInput {
  if (!imported.loan) {
    return { ...input, expenses: [...input.expenses, newExpense(imported.category, { label: imported.label, amount: imported.monthlyPayment, period: 'monthly' })] }
  }
  const target =
    input.expenses.find((expense) => expense.id === targetId && expense.category === 'housing') ??
    input.expenses.find((expense) => expense.category === 'housing' && expense.loan) ??
    input.expenses.find((expense) => expense.category === 'housing' && /mortgage/i.test(expense.label))
  const patch: Partial<BudgetExpense> = {
    amount: imported.monthlyPayment,
    period: 'monthly',
    loan: imported.loan,
    ...(target && target.label.trim() ? {} : { label: imported.label }),
  }
  if (target) {
    return {
      ...input,
      expenses: input.expenses.map((expense) =>
        expense.id === target.id ? { ...expense, ...patch } : expense.loan ? { ...expense, loan: undefined } : expense,
      ),
    }
  }
  return {
    ...input,
    expenses: [...input.expenses.map((expense) => (expense.loan ? { ...expense, loan: undefined } : expense)), newExpense('housing', { ...patch, label: imported.label })],
  }
}

// ---------- Investment and compound interest ----------

export function investmentFromSaved(record: SavedCalculation, current?: BudgetInvestment): BudgetInvestment {
  const base = defaultInvestment({ ...(current ?? {}), enabled: true, sourceName: record.name, lowReturn: undefined, highReturn: undefined })
  if (record.calculatorId === 'compound-interest') {
    const input = record.inputs as CompoundInterestInput
    const years = input.durationUnit === 'months' ? input.duration / 12 : input.duration
    const contribution = (num(input.contribution) * periodsPerYear(input.contributionFrequency || 'monthly')) / 12
    return {
      ...base,
      currentAmount: round2(num(input.principal)),
      returnRate: clamp(num(input.interestRate), -50, 50),
      years: horizon(years),
      contributions: contribution > 0 ? 'custom' : 'none',
      monthlyContribution: round2(contribution),
      adjustForInflation: Boolean(input.adjustForInflation),
      inflationRate: clamp(num(input.inflationRate, base.inflationRate), -10, 30),
    }
  }

  const input = record.inputs as InvestmentInput
  const result = isObject(record.results) ? (record.results as unknown as Partial<InvestmentResult>) : {}
  const ppy = periodsPerYear(input.contributionFrequency || 'monthly')
  const years = input.periodUnit === 'months' ? input.period / 12 : input.period
  const start = input.solveFor === 'pv' ? num(result.startingPrincipal, num(input.startingInvestment)) : num(input.startingInvestment)
  const contributionPerPeriod = input.solveFor === 'pmt' ? num(result.solvedValue, num(input.periodicContribution)) : num(input.periodicContribution)
  const rate = input.solveFor === 'rate' ? num(result.solvedValue, num(input.returnRate)) : num(input.returnRate)
  const solvedYears = input.solveFor === 'periods' && result.elapsedPeriods ? result.elapsedPeriods / ppy : years
  // Withdrawals are negative contributions; the budget projection does not model withdrawals.
  const monthly = Math.max(0, (contributionPerPeriod * ppy) / 12)
  return {
    ...base,
    currentAmount: round2(Math.max(0, start)),
    returnRate: clamp(rate, -50, 50),
    years: horizon(solvedYears),
    contributions: monthly > 0 ? 'custom' : 'none',
    monthlyContribution: round2(monthly),
  }
}

// ---------- Listing ----------

function unavailableReason(record: SavedCalculation): string | undefined {
  if (!isObject(record.inputs)) return 'The saved inputs could not be read.'
  const input = record.inputs
  const required: Record<string, string[]> = {
    salary: ['amount'],
    mortgage: ['homePrice', 'interestRate'],
    amortization: ['principal', 'interestRate'],
    loan: ['interestRate'],
    investment: ['returnRate'],
    'compound-interest': ['principal', 'interestRate'],
  }
  const missing = (required[record.calculatorId] ?? []).filter((key) => typeof input[key] !== 'number' || !Number.isFinite(input[key]))
  if (missing.length > 0) return 'The saved inputs are incomplete.'
  const result = isObject(record.results) ? record.results : {}
  const resultKey: Record<string, string> = { mortgage: 'principalAndInterest', amortization: 'payment', loan: 'payment' }
  const key = resultKey[record.calculatorId]
  if (key && !(typeof result[key] === 'number' && (result[key] as number) > 0)) return 'The saved calculation has no payment to import.'
  return undefined
}

function summary(record: SavedCalculation): string {
  const input = isObject(record.inputs) ? record.inputs : {}
  const result = isObject(record.results) ? record.results : {}
  switch (record.calculatorId) {
    case 'salary':
      return typeof result.annualGross === 'number' ? `${formatCurrency(result.annualGross)} a year before tax` : `${formatCurrency(num(input.amount))} ${String(input.fromFrequency ?? '')}`
    case 'mortgage':
      return `${formatCurrency(num(result.totalMonthlyHousing, num(result.principalAndInterest)))} a month`
    case 'amortization':
    case 'loan':
      return `${formatCurrency(num(result.payment))} per payment`
    case 'investment':
      return `${formatCurrency(num(result.startingPrincipal, num(input.startingInvestment)))} at ${num(input.returnRate)}%`
    case 'compound-interest':
      return `${formatCurrency(num(input.principal))} at ${num(input.interestRate)}%`
    default:
      return ''
  }
}

export function importCandidates(records: SavedCalculation[], kind: ImportKind): ImportCandidate[] {
  const sources = IMPORT_SOURCES[kind]
  return records
    .filter((record) => sources.includes(record.calculatorId))
    .map((record) => ({
      id: record.id,
      name: record.name || CALCULATOR_NAMES[record.calculatorId] || record.calculatorId,
      calculatorId: record.calculatorId,
      calculatorName: CALCULATOR_NAMES[record.calculatorId] ?? record.calculatorId,
      savedAt: record.updatedAt || record.createdAt,
      summary: summary(record),
      unavailable: unavailableReason(record),
    }))
}
