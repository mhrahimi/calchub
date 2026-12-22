import { buildAmortizationSchedule, compareSchedules } from '@/utils/amortization'
import { canadianMonthlyRate, usMonthlyRate } from '@/utils/annuity'
import { calendarDate } from '@/utils/cashFlowDates'
import type { BudgetLoan, MortgageSnapshot, MortgageYear } from './types'

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

function isoMonth(year: number, month: number) {
  return `${year}-${String(month).padStart(2, '0')}-01`
}

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

export function loanMonthlyRate(loan: Pick<BudgetLoan, 'country' | 'rate'>): number {
  return loan.country === 'CA' ? canadianMonthlyRate(loan.rate / 100) : usMonthlyRate(loan.rate / 100)
}

/** Months until a loan is repaid when paying `payment` each month on `balance`. Infinity when the payment cannot cover the interest. */
export function monthsToPayOff(balance: number, monthlyRate: number, payment: number): number {
  if (balance <= 0) return 0
  if (payment <= 0) return Infinity
  if (monthlyRate === 0) return balance / payment
  const ratio = (monthlyRate * balance) / payment
  if (ratio >= 1) return Infinity
  return -Math.log1p(-ratio) / Math.log1p(monthlyRate)
}

/** Interest in the first month; used to check that a payment can reduce the balance at all. */
export function monthlyInterestOn(balance: number, loan: Pick<BudgetLoan, 'country' | 'rate'>): number {
  return balance * loanMonthlyRate(loan)
}

function monthsBetween(fromYear: number, fromMonth: number, toYear: number, toMonth: number) {
  return (toYear * 12 + toMonth) - (fromYear * 12 + fromMonth)
}

/**
 * Principal, interest and equity for one loan. The payment is the total monthly amount the household pays,
 * including property tax and insurance when those are rolled in. Returns null when the loan is already repaid.
 */
export function mortgageSnapshot(
  loan: BudgetLoan,
  monthlyPayment: number,
  asOf: { year: number; month: number },
): MortgageSnapshot | null {
  const rate = loanMonthlyRate(loan)
  const warnings: string[] = []
  const extraMonthly = Math.max(0, loan.extraMonthly ?? 0)
  let balance: number
  let principalAndInterest: number
  let escrow: number
  let calculatedPayment: number | null = null
  let remainingPeriods: number
  let remainingStart = calendarDate(isoMonth(asOf.year, asOf.month))

  if (loan.basis === 'original') {
    const periods = Math.round((loan.termYears ?? 30) * 12)
    const startYear = loan.startYear ?? asOf.year
    const startMonth = loan.startMonth ?? asOf.month
    const principal = loan.loanAmount ?? 0
    const full = buildAmortizationSchedule({
      principal,
      ratePerPeriod: rate,
      periods,
      startDate: calendarDate(isoMonth(startYear, startMonth)),
    })
    calculatedPayment = full.payment
    principalAndInterest = full.payment
    const elapsed = monthsBetween(startYear, startMonth, asOf.year, asOf.month)
    if (elapsed >= periods) return null
    if (elapsed <= 0) {
      balance = principal
      remainingPeriods = periods
      remainingStart = calendarDate(isoMonth(startYear, startMonth))
      if (elapsed < 0) warnings.push('The loan starts after this month, so the first payment is shown.')
    } else {
      const payments = full.schedule.filter((row) => row.event === 'payment')
      balance = payments[elapsed - 1]?.balance ?? 0
      remainingPeriods = periods - elapsed
    }
    escrow = Math.max(0, round2(monthlyPayment - principalAndInterest))
  } else {
    balance = loan.balance ?? 0
    const escrowAmount = loan.escrowIncluded ? Math.min(Math.max(0, loan.escrow ?? 0), monthlyPayment) : 0
    escrow = round2(escrowAmount)
    principalAndInterest = round2(monthlyPayment - escrow)
    const months = monthsToPayOff(balance, rate, principalAndInterest)
    if (!Number.isFinite(months)) throw new Error('The payment does not cover the monthly interest')
    if (months > 1200) throw new Error('At this payment the loan would take more than 100 years to repay')
    remainingPeriods = Math.ceil(months)
  }
  if (balance <= 0.005) return null

  const run = (extraPayment: number, periods: number, payment: number | undefined) =>
    buildAmortizationSchedule({
      principal: round2(balance),
      ratePerPeriod: rate,
      periods,
      ...(payment === undefined ? {} : { payment }),
      startDate: remainingStart,
      extraPayment,
      extraFrequency: 'every',
    })
  // Original loan terms repay the loan on the last scheduled installment, which settles any rounding residue.
  const scheduled = (extraPayment: number) => {
    if (loan.basis !== 'original') return run(extraPayment, remainingPeriods + 1, principalAndInterest)
    const fixed = run(extraPayment, remainingPeriods + 1, principalAndInterest)
    const contractual = run(extraPayment, remainingPeriods, undefined)
    if (contractual.status !== 'success') return fixed
    const scale = fixed.payment > 0 ? contractual.payment / fixed.payment : 1
    return Math.abs(scale - 1) < 0.001 ? contractual : fixed
  }
  const baseline = scheduled(0)
  const projection = extraMonthly > 0 ? scheduled(extraMonthly) : baseline
  const saved = extraMonthly > 0 ? compareSchedules(baseline, projection) : { interestSaved: 0, periodsSaved: 0 }

  // One entry per month: all principal repaid (including extra principal), interest, and the closing balance.
  const months: { principal: number; interest: number; balance: number; date?: string }[] = []
  for (const row of projection.schedule) {
    if (row.event === 'rate_change') continue
    const entry = months[row.period - 1] ?? { principal: 0, interest: 0, balance: 0 }
    entry.principal += row.principal + row.extraPrincipal
    entry.interest += row.interest
    entry.balance = row.balance
    entry.date = row.date
    months[row.period - 1] = entry
  }
  const filled = months.filter(Boolean)
  const balanceAt = (count: number) => (count <= 0 ? balance : count >= filled.length ? 0 : filled[count - 1].balance)

  const first = baseline.schedule.find((row) => row.event === 'payment')
  const thisMonthPrincipal = first?.principal ?? 0
  const thisMonthInterest = first?.interest ?? 0
  const basePayments = baseline.schedule.filter((row) => row.event === 'payment')
  const row61 = basePayments[60]
  const homeValue = loan.homeValue && loan.homeValue > 0 ? loan.homeValue : null
  const growth = 1 + (loan.appreciation ?? 0) / 100
  const valueAt = (years: number) => (homeValue == null ? null : homeValue * Math.pow(growth, years))
  const equityAt = (years: number) => {
    const value = valueAt(years)
    return value == null ? null : value - balanceAt(years * 12)
  }

  // Cover the whole remaining loan, up to the 100 years validation allows.
  const yearCount = Math.min(100, Math.ceil(filled.length / 12))
  const years: MortgageYear[] = [{ year: 0, principal: 0, interest: 0, balance, homeValue: valueAt(0), equity: equityAt(0) }]
  for (let y = 1; y <= yearCount; y++) {
    const slice = filled.slice((y - 1) * 12, y * 12)
    years.push({
      year: y,
      principal: slice.reduce((sum, item) => sum + item.principal, 0),
      interest: slice.reduce((sum, item) => sum + item.interest, 0),
      balance: balanceAt(y * 12),
      homeValue: valueAt(y),
      equity: equityAt(y),
    })
  }

  const lastDate = filled.length > 0 ? filled[filled.length - 1].date : undefined
  let payoffDate: string | null = null
  if (lastDate) {
    const d = calendarDate(lastDate)
    payoffDate = `${MONTH_NAMES[d.getUTCMonth()]} ${d.getUTCFullYear()}`
  }
  const mismatch = loan.basis === 'original' && calculatedPayment != null && monthlyPayment < calculatedPayment - 0.5
  if (mismatch) {
    warnings.push(`Your loan terms need a payment of about ${calculatedPayment!.toFixed(2)} a month, more than the ${monthlyPayment.toFixed(2)} entered.`)
  }

  return {
    basis: loan.basis,
    monthlyPayment,
    principalAndInterest,
    escrow,
    calculatedPayment,
    paymentMismatch: mismatch,
    balance,
    rate: loan.rate,
    monthlyRate: rate,
    thisMonthPrincipal,
    thisMonthInterest,
    principalShareNow: principalAndInterest > 0 ? thisMonthPrincipal / principalAndInterest : 0,
    principalShareIn5Years: row61 && principalAndInterest > 0 ? row61.principal / principalAndInterest : null,
    remainingMonths: filled.length,
    payoffDate,
    interestRemaining: projection.totalInterest,
    extraMonthly,
    interestSaved: saved.interestSaved,
    monthsSaved: saved.periodsSaved,
    homeValue,
    equityNow: equityAt(0),
    equityIn5Years: equityAt(5),
    equityIn10Years: equityAt(10),
    balanceIn5Years: balanceAt(60),
    balanceIn10Years: balanceAt(120),
    years,
    warnings,
  }
}
