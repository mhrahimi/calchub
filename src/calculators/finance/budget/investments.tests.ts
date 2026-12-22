// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { loadBudgetDraft, saveBudgetDraft } from '@/persistence/budgetDraft'
import { buildBudgetCharts, calculateBudget } from './calculate'
import { defaultInvestment, defaultLoan, exampleBudget, newExpense } from './defaults'
import { validateBudget } from './validation'
import type { BudgetInput, BudgetInvestment } from './types'

const NOW = new Date(2026, 5, 15)

function budget(investment: Partial<BudgetInvestment>, patch: Partial<BudgetInput> = {}): BudgetInput {
  return { ...exampleBudget(NOW), investment: defaultInvestment(investment), ...patch }
}

function withMortgage(investment: Partial<BudgetInvestment>): BudgetInput {
  const input = budget(investment)
  return {
    ...input,
    expenses: input.expenses.map((expense) =>
      expense.label === 'Mortgage' ? { ...expense, loan: { ...defaultLoan('US', NOW), basis: 'statement', balance: 380000, rate: 6.5 } } : expense,
    ),
  }
}

describe('investment projection', () => {
  it('is left out until investments are added', () => {
    expect(calculateBudget(exampleBudget(NOW)).investment).toBeNull()
    expect(calculateBudget(budget({ enabled: false, currentAmount: 10000 })).investment).toBeNull()
  })

  it('grows the starting amount monthly at the expected return', () => {
    const result = calculateBudget(budget({ currentAmount: 10000, returnRate: 7, years: 10, contributions: 'none' }))
    const projection = result.investment!
    expect(projection.endingBalance).toBeCloseTo(10000 * Math.pow(1.07, 10), 0)
    expect(projection.totalReturn).toBeCloseTo(projection.endingBalance - 10000, 0)
    expect(projection.totalContributions).toBe(0)
    expect(projection.timeline).toHaveLength(11)
    expect(projection.timeline[0].earned).toBe(0)
    expect(projection.timeline[1].earned).toBeCloseTo(700, 0)
  })

  it('uses saving lines from the budget as the monthly contribution by default', () => {
    const input = budget({ currentAmount: 0, returnRate: 0, years: 5 })
    const projection = calculateBudget(input).investment!
    expect(projection.contributionSource).toBe('budget')
    expect(projection.monthlyContribution).toBe(300)
    expect(projection.endingBalance).toBeCloseTo(300 * 60, 0)

    const custom = calculateBudget(budget({ currentAmount: 0, returnRate: 0, years: 1, contributions: 'custom', monthlyContribution: 50 })).investment!
    expect(custom.endingBalance).toBeCloseTo(600, 0)
    const none = calculateBudget(budget({ currentAmount: 1000, returnRate: 5, years: 1, contributions: 'none' })).investment!
    expect(none.monthlyContribution).toBe(0)
  })

  it('includes pre-tax retirement and employer match in contributions from the budget', () => {
    const input = budget(
      { currentAmount: 0, returnRate: 0, years: 1 },
      {
        incomes: [exampleBudget(NOW).incomes[0] && { ...exampleBudget(NOW).incomes[0], amount: 90000, period: 'yearly', basis: 'gross', retirementPercent: 10, matchPercent: 50, matchCapPercent: 10 }],
        tax: { country: 'US', jurisdictionId: 'texas', filingStatus: 'single', taxYear: 2026 },
        expenses: [newExpense('savings', { label: 'Index fund', amount: 100 })],
      },
    )
    const result = calculateBudget(input)
    const expected = 100 + (result.income.preTaxRetirement + result.income.employerMatch) / 12
    expect(result.investment!.monthlyContribution).toBeCloseTo(expected, 1)
    expect(result.income.employerMatch).toBeGreaterThan(0)
  })

  it('shows future values in today’s money when inflation is applied', () => {
    const nominal = calculateBudget(budget({ currentAmount: 10000, returnRate: 7, years: 10, contributions: 'none' })).investment!
    const real = calculateBudget(budget({ currentAmount: 10000, returnRate: 7, years: 10, contributions: 'none', adjustForInflation: true, inflationRate: 2.5 })).investment!
    expect(real.endingBalance).toBeCloseTo(nominal.endingBalance, 0)
    expect(real.endingRealBalance).toBeCloseTo(nominal.endingBalance / Math.pow(1.025, 10), 0)
    expect(real.realReturn).toBeCloseTo((1.07 / 1.025 - 1) * 100, 2)
    expect(nominal.realReturn).toBe(7)
  })

  it('projects lower and higher return rates around the expected return', () => {
    const projection = calculateBudget(budget({ currentAmount: 10000, returnRate: 7, years: 20, contributions: 'none' })).investment!
    expect(projection.lowReturn).toBe(5)
    expect(projection.highReturn).toBe(9)
    expect(projection.endingLow).toBeLessThan(projection.endingBalance)
    expect(projection.endingHigh).toBeGreaterThan(projection.endingBalance)
    const last = projection.timeline[projection.timeline.length - 1]
    expect(last.earnedLow).toBeLessThan(last.earned)
    expect(last.earnedHigh).toBeGreaterThan(last.earned)

    const custom = calculateBudget(budget({ currentAmount: 10000, returnRate: 7, lowReturn: 3, highReturn: 8 })).investment!
    expect(custom.lowReturn).toBe(3)
    expect(custom.highReturn).toBe(8)
  })

  it('places the mortgage payoff on the timeline and extends the timeline to reach it', () => {
    const result = calculateBudget(withMortgage({ currentAmount: 50000, returnRate: 6, years: 10, contributions: 'none' }))
    const projection = result.investment!
    const mortgage = result.mortgage!
    expect(projection.payoff?.month).toBe(mortgage.remainingMonths)
    expect(projection.payoff?.date).toBe(mortgage.payoffDate)
    expect(projection.years).toBeGreaterThanOrEqual(Math.ceil(mortgage.remainingMonths / 12))
    expect(projection.payoff?.investmentAtPayoff).toBeGreaterThan(50000)
    const afterPayoff = projection.timeline.find((row) => row.year * 12 >= mortgage.remainingMonths)
    expect(afterPayoff?.mortgageBalance).toBe(0)
    expect(projection.timeline[0].mortgageBalance).toBe(380000)
    expect(result.insights.some((insight) => insight.id === 'investment-payoff')).toBe(true)
  })

  it('draws the timeline with a payoff marker and the yearly return chart', () => {
    const charts = buildBudgetCharts(calculateBudget(withMortgage({ currentAmount: 50000 })))
    const timeline = charts.find((chart) => chart.title?.startsWith('Investments and mortgage over time'))!
    expect(timeline.type).toBe('line')
    expect(timeline.series.map((series) => series.name)).toEqual(expect.arrayContaining(['Mortgage balance']))
    expect(timeline.series).toHaveLength(4)
    expect(timeline.annotations?.[0].label).toMatch(/^Mortgage paid off/)
    expect(typeof timeline.annotations?.[0].x).toBe('number')
    const yearly = charts.find((chart) => chart.title?.startsWith('Return earned each year'))!
    expect(yearly.type).toBe('bar')
    expect(yearly.series).toHaveLength(3)
  })

  it('keeps the mortgage balance falling on loans that last more than 50 years', () => {
    const input = withMortgage({ currentAmount: 1000, years: 60 })
    const long = { ...input, expenses: input.expenses.map((expense) => (expense.loan ? { ...expense, amount: 2600, loan: { ...expense.loan, balance: 900000, rate: 3 } } : expense)) }
    const projection = calculateBudget(long).investment!
    expect(projection.timeline[51].mortgageBalance!).toBeLessThan(projection.timeline[50].mortgageBalance!)
    expect(projection.timeline[60].mortgageBalance!).toBeLessThan(projection.timeline[51].mortgageBalance!)
  })

  it('does not block the budget with values from removed investments', () => {
    expect(validateBudget(budget({ enabled: false, returnRate: 80, years: 0 })).valid).toBe(true)
    localStorage.clear()
    saveBudgetDraft(budget({ enabled: false, currentAmount: 777 }))
    expect(loadBudgetDraft(NOW)?.investment?.currentAmount).toBe(777)
  })

  it('validates investment limits and keeps old drafts loading', () => {
    expect(validateBudget(budget({ returnRate: 60 })).valid).toBe(false)
    expect(validateBudget(budget({ years: 0 })).valid).toBe(false)
    expect(validateBudget(budget({ inflationRate: 40 })).valid).toBe(false)
    const order = validateBudget(budget({ lowReturn: 9, highReturn: 4 }))
    expect(order.valid).toBe(false)
    if (!order.valid) expect(order.errors['investment.lowReturn']).toBeTruthy()

    localStorage.clear()
    saveBudgetDraft(exampleBudget(NOW))
    expect(loadBudgetDraft(NOW)?.investment).toBeUndefined()
    const input = budget({ currentAmount: 12345 })
    saveBudgetDraft(input)
    expect(loadBudgetDraft(NOW)?.investment?.currentAmount).toBe(12345)
  })
})
