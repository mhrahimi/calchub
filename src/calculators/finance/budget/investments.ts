import { round2 } from './income'
import type { BudgetInvestment, InvestmentProjection, InvestmentYear, MortgageSnapshot } from './types'

export interface ProjectionContext {
  /** Monthly amount from saving lines, pre-tax retirement and employer match. */
  budgetMonthlyContribution: number
  mortgage: MortgageSnapshot | null
  asOf: { year: number; month: number }
}

const clampRate = (rate: number) => Math.min(50, Math.max(-50, rate))

/** Monthly balances for `months` months, with the contribution added at the end of each month. Index 0 is today. */
function monthlyBalances(start: number, annualRate: number, contribution: number, months: number): number[] {
  const monthlyRate = Math.pow(1 + annualRate / 100, 1 / 12) - 1
  const balances = [start]
  let balance = start
  for (let month = 1; month <= months; month++) {
    balance = balance * (1 + monthlyRate) + contribution
    balances.push(Math.max(0, balance))
  }
  return balances
}

export function monthlyContributionFor(investment: BudgetInvestment, budgetMonthlyContribution: number): number {
  if (investment.contributions === 'none') return 0
  if (investment.contributions === 'custom') return Math.max(0, investment.monthlyContribution ?? 0)
  return Math.max(0, budgetMonthlyContribution)
}

/**
 * Projects invested money forward month by month. Future values can be shown in today's money.
 * The mortgage payoff is placed on the same timeline when loan details exist.
 */
export function projectInvestments(investment: BudgetInvestment | undefined, context: ProjectionContext): InvestmentProjection | null {
  if (!investment?.enabled) return null

  const mortgage = context.mortgage
  const payoffMonth = mortgage && mortgage.remainingMonths > 0 ? mortgage.remainingMonths : null
  // Keep the payoff on the chart even when it falls after the chosen horizon.
  const horizon = Math.min(60, Math.max(investment.years, payoffMonth ? Math.ceil(payoffMonth / 12) : 0))
  const months = horizon * 12

  const contribution = monthlyContributionFor(investment, context.budgetMonthlyContribution)
  const expected = investment.returnRate
  const low = clampRate(investment.lowReturn ?? expected - 2)
  const high = clampRate(investment.highReturn ?? expected + 2)
  const start = Math.max(0, investment.currentAmount)
  const inflation = investment.adjustForInflation ? investment.inflationRate / 100 : 0
  const deflate = (value: number, years: number) => value / Math.pow(1 + inflation, years)

  const expectedPath = monthlyBalances(start, expected, contribution, months)
  const lowPath = monthlyBalances(start, low, contribution, months)
  const highPath = monthlyBalances(start, high, contribution, months)

  const mortgageAt = (year: number) => {
    if (!mortgage) return { balance: null, equity: null }
    const row = mortgage.years.find((item) => item.year === year)
    if (row) return { balance: row.balance, equity: row.equity }
    const paid = payoffMonth != null && year * 12 >= payoffMonth
    const last = mortgage.years[mortgage.years.length - 1]
    const balance = paid ? 0 : (last?.balance ?? null)
    // Home value keeps changing at the same yearly rate after the recorded rows.
    const homeValue = mortgage.homeValue != null && last?.homeValue != null && last.year > 0
      ? mortgage.homeValue * Math.pow(last.homeValue / mortgage.homeValue, year / last.year)
      : mortgage.homeValue
    return { balance, equity: homeValue == null || balance == null ? null : homeValue - balance }
  }

  const timeline: InvestmentYear[] = []
  for (let year = 0; year <= horizon; year++) {
    const index = year * 12
    const previous = Math.max(0, index - 12)
    const earnedIn = (path: number[]) => (year === 0 ? 0 : path[index] - path[previous] - contribution * 12)
    const loan = mortgageAt(year)
    timeline.push({
      year,
      calendarYear: context.asOf.year + year,
      balance: round2(expectedPath[index]),
      realBalance: round2(deflate(expectedPath[index], year)),
      low: round2(deflate(lowPath[index], year)),
      high: round2(deflate(highPath[index], year)),
      contributed: round2(start + contribution * index),
      earned: round2(deflate(earnedIn(expectedPath), year)),
      earnedLow: round2(deflate(earnedIn(lowPath), year)),
      earnedHigh: round2(deflate(earnedIn(highPath), year)),
      mortgageBalance: loan.balance == null ? null : round2(deflate(loan.balance, year)),
      equity: loan.equity == null ? null : round2(deflate(loan.equity, year)),
    })
  }

  const last = timeline[timeline.length - 1]
  const realReturn = ((1 + expected / 100) / (1 + inflation) - 1) * 100
  let payoff: InvestmentProjection['payoff'] = null
  if (mortgage && payoffMonth) {
    const yearsFromNow = payoffMonth / 12
    const payoffDate = new Date(Date.UTC(context.asOf.year, context.asOf.month - 1 + payoffMonth, 1))
    const withinHorizon = payoffMonth <= months
    payoff = {
      month: payoffMonth,
      yearsFromNow: Math.round(yearsFromNow * 100) / 100,
      calendarYear: payoffDate.getUTCFullYear(),
      date: mortgage.payoffDate,
      investmentAtPayoff: withinHorizon ? round2(deflate(expectedPath[payoffMonth], yearsFromNow)) : null,
      withinHorizon,
    }
  }

  const totalContributions = contribution * months
  return {
    years: horizon,
    monthlyContribution: round2(contribution),
    contributionSource: investment.contributions,
    returnRate: expected,
    lowReturn: low,
    highReturn: high,
    adjustedForInflation: investment.adjustForInflation,
    inflationRate: investment.inflationRate,
    realReturn: Math.round(realReturn * 100) / 100,
    startingAmount: round2(start),
    endingBalance: last.balance,
    endingRealBalance: last.realBalance,
    endingLow: last.low,
    endingHigh: last.high,
    totalContributions: round2(totalContributions),
    totalReturn: round2(last.balance - start - totalContributions),
    payoff,
    timeline,
  }
}
