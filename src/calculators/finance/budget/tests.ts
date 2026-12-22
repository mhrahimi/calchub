import { describe, expect, it } from 'vitest'
import { calculateIncomeTax } from '@/calculators/tax/incomeTax/calculate'
import { calculateSalary } from '../salary/calculate'
import { buildBudgetCharts, buildBudgetTable, calculateBudget, explainBudget } from './calculate'
import { blankBudget, defaultLoan, defaultOptions, exampleBudget, newExpense, newIncome } from './defaults'
import { computeHouseholdIncome } from './income'
import { mortgageSnapshot } from './mortgage'
import { annualAmount, isNonMonthly, monthlyAmount, resolveDisplay } from './periods'
import { validateBudget } from './validation'
import type { BudgetInput, BudgetLoan, BudgetTaxProfile } from './types'

const NOW = new Date(2026, 5, 15)
const tx: BudgetTaxProfile = { country: 'US', jurisdictionId: 'texas', filingStatus: 'single', taxYear: 2026 }

function statementLoan(patch: Partial<BudgetLoan> = {}): BudgetLoan {
  return { ...defaultLoan('US', NOW), basis: 'statement', rate: 6.5, balance: 380000, ...patch }
}

function budget(patch: Partial<BudgetInput> = {}): BudgetInput {
  return { ...exampleBudget(NOW), ...patch }
}

const asOf = { year: 2026, month: 6 }

describe('budget periods', () => {
  it('converts every period to a yearly and monthly amount', () => {
    expect(annualAmount(100, 'weekly')).toBe(5200)
    expect(annualAmount(100, 'biweekly')).toBe(2600)
    expect(annualAmount(100, 'semimonthly')).toBe(2400)
    expect(annualAmount(120, 'quarterly')).toBe(480)
    expect(annualAmount(50, 'hourly', 30)).toBe(78000)
    expect(monthlyAmount(1200, 'yearly')).toBe(100)
    expect(isNonMonthly('semiannual')).toBe(true)
    expect(isNonMonthly('monthly')).toBe(false)
  })

  it('falls back to monthly when paycheck display is not available', () => {
    expect(resolveDisplay('paycheck', [newIncome({ period: 'monthly' })]).period).toBe('monthly')
    expect(resolveDisplay('paycheck', [newIncome({ period: 'biweekly' })]).perYear).toBe(26)
  })
})

describe('budget with simple inputs', () => {
  it('adds up take-home pay, spending and what is left over', () => {
    const input = budget()
    const r = calculateBudget(input)
    const takeHome = 2417 * 26
    expect(r.income.takeHome).toBe(takeHome)
    expect(r.income.anyGross).toBe(false)
    expect(r.totals.expenseLines).toBeCloseTo(
      2318 * 12 + 310 * 12 + 165 * 52 + 420 * 12 + 780 * 2 + 34 * 12 + 250 * 12 + 300 * 12,
      2,
    )
    expect(r.leftover).toBeCloseTo(takeHome - r.totals.expenseLines, 2)
    expect(r.shortfall).toBe(false)
    expect(r.mortgage).toBeNull()
    expect(r.insights.some((insight) => insight.id === 'non-monthly')).toBe(true)
    expect(r.paychecks).toEqual({ perYear: 26, extraMonths: 2 })
  })

  it('splits pay after tax into needs, wants and saving that cover the whole amount', () => {
    const r = calculateBudget(budget())
    const { split } = r
    const total = split.needs.amount + split.wants.amount + split.savings.amount + split.unassigned.amount
    expect(total).toBeCloseTo(split.base, 2)
    expect(r.savingsRate).toBeCloseTo((split.savings.amount + split.unassigned.amount) / split.base, 6)
  })

  it('reports a shortfall when spending is more than income', () => {
    const input = budget({
      incomes: [newIncome({ amount: 1000 })],
      expenses: [newExpense('housing', { label: 'Rent', amount: 1500 })],
    })
    const r = calculateBudget(input)
    expect(r.shortfall).toBe(true)
    expect(r.monthlyLeftover).toBe(-500)
    expect(r.insights[0].id).toBe('shortfall')
    const pool = r.flows.links.filter((link) => link.target === 'pool').reduce((sum, link) => sum + link.value, 0)
    expect(pool).toBeCloseTo(18000, 2)
  })

  it('shows amounts per paycheck when asked', () => {
    const input = budget({ options: { ...defaultOptions(), display: 'paycheck' } })
    const r = calculateBudget(input)
    expect(r.display.perYear).toBe(26)
    const sankey = buildBudgetCharts(r).find((chart) => chart.type === 'sankey')
    expect(sankey?.title).toContain('per paycheck')
    const intoPool = sankey!.flows!.links.filter((link) => link.target === 'pool').reduce((sum, link) => sum + link.value, 0)
    expect(intoPool).toBeCloseTo(2417, 1)
  })

  it('works from a blank start without errors', () => {
    const blank = blankBudget(NOW)
    blank.incomes[0].amount = 3000
    expect(validateBudget(blank).valid).toBe(true)
    const r = calculateBudget(blank)
    expect(r.leftover).toBe(36000)
    expect(buildBudgetTable(r).rows).toHaveLength(0)
  })

  it('builds a table row for each line', () => {
    const r = calculateBudget(budget())
    const table = buildBudgetTable(r)
    expect(table.rows).toHaveLength(8)
    expect(table.rows[2]).toMatchObject({ line: 'Groceries', amount: 715 })
    expect(explainBudget(budget(), r).steps.length).toBeGreaterThan(3)
  })
})

describe('household take-home', () => {
  it('matches the salary calculator for one gross income', () => {
    const income = newIncome({ amount: 100000, period: 'yearly', basis: 'gross', retirementPercent: 10, benefitDeductions: 200 })
    const household = computeHouseholdIncome([{ ...income, period: 'yearly' }], tx)
    const salary = calculateSalary({
      amount: 100000,
      fromFrequency: 'annual',
      toFrequency: 'annual',
      country: 'US',
      jurisdictionId: 'texas',
      filingStatus: 'single',
      pretaxRetirement: 10000,
      pretaxDeductions: 200,
    })
    expect(household.lines[0].takeHome).toBeCloseTo(salary.estimatedNetAnnual!, 2)
    expect(household.payrollTax).toBeCloseTo(salary.payrollTotal!, 2)
  })

  it('charges payroll tax on pre-tax retirement money', () => {
    const base = newIncome({ amount: 80000, period: 'yearly', basis: 'gross' })
    const saver = { ...base, id: 'saver', retirementPercent: 15 }
    const a = computeHouseholdIncome([base], tx)
    const b = computeHouseholdIncome([saver], tx)
    expect(b.payrollTax).toBe(a.payrollTax)
    expect(b.lines[0].incomeTax).toBeLessThan(a.lines[0].incomeTax)
    expect(b.lines[0].retirement).toBe(12000)
  })

  it('files one joint return for married earners and sums to the engine total', () => {
    const joint: BudgetTaxProfile = { ...tx, filingStatus: 'married_joint' }
    const you = newIncome({ id: 'a', amount: 90000, period: 'yearly', basis: 'gross', earner: 'you' })
    const partner = newIncome({ id: 'b', amount: 30000, period: 'yearly', basis: 'gross', earner: 'partner' })
    const household = computeHouseholdIncome([you, partner], joint)
    const reference = calculateIncomeTax({
      country: 'US',
      jurisdictionId: 'texas',
      taxYear: 2026,
      grossIncome: 120000,
      pretaxDeductions: 0,
      filingStatus: 'married_joint',
      useStandardDeduction: true,
    })
    const incomeTax = household.lines.reduce((sum, line) => sum + line.incomeTax, 0)
    expect(incomeTax).toBeCloseTo(reference.totalTax, 2)
    expect(household.lines[0].incomeTax).toBeGreaterThan(household.lines[1].incomeTax)
  })

  it('files separately for each earner when not married filing jointly', () => {
    const you = newIncome({ id: 'a', amount: 90000, period: 'yearly', basis: 'gross', earner: 'you' })
    const partner = newIncome({ id: 'b', amount: 30000, period: 'yearly', basis: 'gross', earner: 'partner' })
    const household = computeHouseholdIncome([you, partner], tx)
    const solo = (gross: number) =>
      calculateIncomeTax({ country: 'US', jurisdictionId: 'texas', taxYear: 2026, grossIncome: gross, pretaxDeductions: 0, filingStatus: 'single', useStandardDeduction: true }).totalTax
    expect(household.lines[0].incomeTax).toBeCloseTo(solo(90000), 2)
    expect(household.lines[1].incomeTax).toBeCloseTo(solo(30000), 2)
  })

  it('applies Additional Medicare tax to joint household wages', () => {
    const joint: BudgetTaxProfile = { ...tx, filingStatus: 'married_joint' }
    const a = newIncome({ id: 'a', amount: 200000, period: 'yearly', basis: 'gross', earner: 'you' })
    const b = newIncome({ id: 'b', amount: 200000, period: 'yearly', basis: 'gross', earner: 'partner' })
    const household = computeHouseholdIncome([a, b], joint)
    const each = 200000 * 0.0145 + Math.min(200000, 184500) * 0.062
    expect(household.payrollTax).toBeCloseTo(2 * each + 150000 * 0.009, 2)
    expect(household.payrollLabels.find((item) => item.label === 'Additional Medicare')?.amount).toBeCloseTo(1350, 2)
  })

  it('estimates Canadian take-home with provincial tax', () => {
    const ca: BudgetTaxProfile = { country: 'CA', jurisdictionId: 'ontario', filingStatus: 'single', taxYear: 2026 }
    const household = computeHouseholdIncome([newIncome({ amount: 90000, period: 'yearly', basis: 'gross' })], ca)
    expect(household.federalTax).toBeGreaterThan(0)
    expect(household.regionalTax).toBeGreaterThan(0)
    expect(household.payrollLabels.map((item) => item.label)).toContain('CPP')
    expect(household.lines[0].takeHome).toBeLessThan(90000)
  })

  it('mixes take-home entries with gross entries', () => {
    const gross = newIncome({ id: 'g', amount: 60000, period: 'yearly', basis: 'gross' })
    const side = newIncome({ id: 's', amount: 500, period: 'monthly' })
    const household = computeHouseholdIncome([gross, side], tx)
    expect(household.lines[1].takeHome).toBe(6000)
    expect(household.lines[1].incomeTax).toBe(0)
  })

  it('computes an hourly income and its employer match', () => {
    const hourly = newIncome({
      amount: 40,
      period: 'hourly',
      hoursPerWeek: 30,
      basis: 'gross',
      retirementPercent: 3,
      matchPercent: 50,
      matchCapPercent: 6,
    })
    const household = computeHouseholdIncome([hourly], tx)
    expect(household.lines[0].annualGross).toBe(62400)
    expect(household.lines[0].match).toBeCloseTo(62400 * 0.03 * 0.5, 2)
  })

  it('requires a tax profile for gross income', () => {
    expect(() => computeHouseholdIncome([newIncome({ basis: 'gross', amount: 1000 })], undefined)).toThrow()
  })

  it('feeds a gross income into the full budget', () => {
    const input = budget({
      incomes: [newIncome({ amount: 100000, period: 'yearly', basis: 'gross', retirementPercent: 6, matchPercent: 50, matchCapPercent: 6 })],
      expenses: [newExpense('housing', { label: 'Rent', amount: 2000 })],
      tax: tx,
    })
    const r = calculateBudget(input)
    expect(r.income.allGross).toBe(true)
    expect(r.income.gross).toBe(100000)
    expect(r.income.preTaxRetirement).toBe(6000)
    expect(r.income.employerMatch).toBe(3000)
    expect(r.income.effectiveRate).toBeGreaterThan(0.1)
    expect(r.housing.shareOfGross).toBeCloseTo(0.24, 6)
    expect(r.split.savings.amount).toBeGreaterThanOrEqual(6000)
    const flowIn = r.flows.links.filter((link) => link.source.startsWith('inc:')).reduce((sum, link) => sum + link.value, 0)
    expect(flowIn).toBeCloseTo(100000, 1)
    expect(r.takeHomeSlices.reduce((sum, slice) => sum + slice.amount, 0)).toBeCloseTo(100000, 1)
  })
})

describe('mortgage snapshot', () => {
  const rate = 0.065 / 12

  it('reads principal and interest from a statement balance and payment', () => {
    const m = mortgageSnapshot(statementLoan(), 2500, asOf)!
    expect(m.thisMonthInterest).toBeCloseTo(380000 * rate, 1)
    expect(m.thisMonthPrincipal).toBeCloseTo(2500 - 380000 * rate, 1)
    expect(m.principalShareNow).toBeCloseTo(m.thisMonthPrincipal / 2500, 6)
    const months = -Math.log1p(-(rate * 380000) / 2500) / Math.log1p(rate)
    expect(m.remainingMonths).toBeGreaterThanOrEqual(Math.ceil(months))
    expect(m.remainingMonths).toBeLessThanOrEqual(Math.ceil(months) + 1)
    expect(m.interestRemaining).toBeCloseTo(2500 * months - 380000, -3)
    expect(m.years[0].balance).toBe(380000)
    expect(m.years[m.years.length - 1].balance).toBe(0)
  })

  it('takes property tax and insurance out of a payment that includes them', () => {
    const m = mortgageSnapshot(statementLoan({ escrowIncluded: true, escrow: 600 }), 2900, asOf)!
    expect(m.escrow).toBe(600)
    expect(m.principalAndInterest).toBe(2300)
    expect(m.thisMonthInterest + m.thisMonthPrincipal).toBeCloseTo(2300, 1)
  })

  it('finds the balance from original terms and infers taxes and insurance', () => {
    const loan: BudgetLoan = {
      ...statementLoan({ basis: 'original', loanAmount: 400000, termYears: 30, startYear: 2024, startMonth: 6 }),
    }
    const m = mortgageSnapshot(loan, 2900, asOf)!
    const payment = (400000 * rate) / (1 - Math.pow(1 + rate, -360))
    const balance = 400000 * Math.pow(1 + rate, 24) - (payment * (Math.pow(1 + rate, 24) - 1)) / rate
    expect(m.calculatedPayment).toBeCloseTo(payment, 2)
    expect(m.balance).toBeCloseTo(balance, 0)
    expect(m.escrow).toBeCloseTo(2900 - payment, 1)
    expect(m.remainingMonths).toBeGreaterThanOrEqual(335)
    expect(m.remainingMonths).toBeLessThanOrEqual(337)
    expect(m.paymentMismatch).toBe(false)
  })

  it('flags a payment that is below what the loan terms require', () => {
    const loan = statementLoan({ basis: 'original', loanAmount: 400000, termYears: 30, startYear: 2024, startMonth: 6 })
    const m = mortgageSnapshot(loan, 2000, asOf)!
    expect(m.paymentMismatch).toBe(true)
    expect(m.warnings.length).toBeGreaterThan(0)
  })

  it('shows what extra principal saves', () => {
    const plain = mortgageSnapshot(statementLoan(), 2500, asOf)!
    const extra = mortgageSnapshot(statementLoan({ extraMonthly: 300 }), 2500, asOf)!
    expect(extra.interestSaved).toBeGreaterThan(50000)
    expect(extra.monthsSaved).toBeGreaterThan(36)
    expect(extra.remainingMonths).toBe(plain.remainingMonths - extra.monthsSaved)
    expect(extra.interestRemaining).toBeCloseTo(plain.interestRemaining - extra.interestSaved, 2)
  })

  it('projects equity from the home value and price growth', () => {
    const m = mortgageSnapshot(statementLoan({ homeValue: 500000, appreciation: 3 }), 2500, asOf)!
    expect(m.equityNow).toBe(120000)
    expect(m.equityIn5Years).toBeCloseTo(500000 * Math.pow(1.03, 5) - m.balanceIn5Years, 2)
    expect(m.equityIn10Years!).toBeGreaterThan(m.equityIn5Years!)
    expect(m.years[1].equity).toBeCloseTo(500000 * 1.03 - m.years[1].balance, 2)
  })

  it('uses the Canadian semi-annual compounding convention', () => {
    const us = mortgageSnapshot(statementLoan(), 2500, asOf)!
    const ca = mortgageSnapshot(statementLoan({ country: 'CA' }), 2500, asOf)!
    expect(ca.thisMonthInterest).toBeLessThan(us.thisMonthInterest)
  })

  it('returns null for a loan that is already repaid', () => {
    const loan = statementLoan({ basis: 'original', loanAmount: 100000, termYears: 10, startYear: 2010, startMonth: 1 })
    expect(mortgageSnapshot(loan, 1200, asOf)).toBeNull()
  })

  it('shows a loan that ends within the year', () => {
    const m = mortgageSnapshot(statementLoan({ balance: 5000 }), 2000, asOf)!
    expect(m.remainingMonths).toBe(3)
    expect(m.years).toHaveLength(2)
    expect(m.years[1].balance).toBe(0)
  })
})

describe('budget with a mortgage', () => {
  function withLoan(loan: BudgetLoan, amount = 2500): BudgetInput {
    return budget({
      expenses: [newExpense('housing', { label: 'Mortgage', amount, loan }), newExpense('food', { label: 'Groceries', amount: 600 })],
    })
  }

  it('adds principal to net worth growth and equity charts', () => {
    const input = withLoan(statementLoan({ homeValue: 500000, appreciation: 3, extraMonthly: 200 }))
    const r = calculateBudget(input)
    expect(r.mortgage).not.toBeNull()
    expect(r.totals.extraPrincipal).toBe(2400)
    expect(r.netWorthGrowth.principal).toBeGreaterThan(r.totals.extraPrincipal)
    expect(r.leftover).toBeCloseTo(2417 * 26 - 2500 * 12 - 600 * 12 - 2400, 2)
    const titles = buildBudgetCharts(r).map((chart) => chart.title)
    expect(titles).toContain('Loan balance and home equity')
    expect(titles).toContain('Principal vs interest by year')
    expect(r.insights.some((insight) => insight.id === 'mortgage-split')).toBe(true)
    expect(r.insights.some((insight) => insight.id === 'mortgage-extra')).toBe(true)
  })

  it('breaks the mortgage line into interest, principal and escrow when lines are shown', () => {
    const input = withLoan(statementLoan({ escrowIncluded: true, escrow: 500 }), 2900)
    input.options = { ...defaultOptions(), showLines: true }
    const r = calculateBudget(input)
    const ids = r.flows.nodes.map((node) => node.id)
    expect(ids).toEqual(expect.arrayContaining(['loan:interest', 'loan:principal', 'loan:escrow']))
    const mortgageLine = `line:${input.expenses[0].id}`
    const out = r.flows.links.filter((link) => link.source === mortgageLine).reduce((sum, link) => sum + link.value, 0)
    expect(out).toBeCloseTo(2900 * 12, 1)
    const escrow = r.flows.links.find((link) => link.target === 'loan:escrow')!
    expect(escrow.value).toBe(6000)
  })

  it('balances money into and out of the take-home pool', () => {
    for (const showLines of [false, true]) {
      const input = withLoan(statementLoan({ extraMonthly: 100 }))
      input.options = { ...defaultOptions(), showLines }
      const r = calculateBudget(input)
      const pool = r.flows.links.filter((link) => link.source === 'pool').reduce((sum, link) => sum + link.value, 0)
      const into = r.flows.links.filter((link) => link.target === 'pool').reduce((sum, link) => sum + link.value, 0)
      expect(pool).toBeCloseTo(into, 1)
      for (const link of r.flows.links) {
        expect(r.flows.nodes.some((node) => node.id === link.source)).toBe(true)
        expect(r.flows.nodes.some((node) => node.id === link.target)).toBe(true)
      }
    }
  })

  it('treats a repaid loan as an ordinary cost and says so', () => {
    const loan = statementLoan({ basis: 'original', loanAmount: 100000, termYears: 10, startYear: 2010, startMonth: 1 })
    const r = calculateBudget(withLoan(loan, 1200))
    expect(r.mortgage).toBeNull()
    expect(r.warnings.join(' ')).toContain('already repaid')
  })
})

describe('budget validation', () => {
  it('accepts the example budget', () => {
    expect(validateBudget(exampleBudget(NOW)).valid).toBe(true)
  })

  it('needs a tax profile for gross pay', () => {
    const input = budget({ incomes: [newIncome({ amount: 80000, period: 'yearly', basis: 'gross' })] })
    const result = validateBudget(input)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors['tax.jurisdictionId']).toBeTruthy()
    expect(validateBudget({ ...input, tax: tx }).valid).toBe(true)
    const unknown = validateBudget({ ...input, tax: { ...tx, jurisdictionId: 'atlantis' } })
    expect(unknown.valid).toBe(false)
  })

  it('reports errors against the offending row', () => {
    const input = budget()
    input.expenses[3].amount = -5
    const result = validateBudget(input)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors['expenses.3.amount']).toBe('Amount cannot be negative')
  })

  it('allows one loan, on a housing line', () => {
    const input = budget()
    input.expenses[0].loan = statementLoan()
    input.expenses[1].loan = statementLoan()
    const twice = validateBudget(input)
    expect(twice.valid).toBe(false)
    if (!twice.valid) expect(twice.errors['expenses.1.loan']).toContain('Only one loan')
    const other = budget()
    other.expenses[2].loan = statementLoan()
    const wrong = validateBudget(other)
    expect(wrong.valid).toBe(false)
    if (!wrong.valid) expect(wrong.errors['expenses.2.loan']).toContain('housing')
  })

  it('rejects a payment that does not cover the interest', () => {
    const input = budget()
    input.expenses[0].amount = 1500
    input.expenses[0].loan = statementLoan()
    const result = validateBudget(input)
    expect(result.valid).toBe(false)
    if (!result.valid) expect(result.errors['expenses.0.amount']).toContain('interest')
  })

  it('needs hours for hourly pay and a believable deduction total', () => {
    const hourly = budget({ incomes: [newIncome({ amount: 30, period: 'hourly' })] })
    const a = validateBudget(hourly)
    expect(a.valid).toBe(false)
    if (!a.valid) expect(a.errors['incomes.0.hoursPerWeek']).toBeTruthy()
    const heavy = budget({
      incomes: [newIncome({ amount: 1000, period: 'monthly', basis: 'gross', retirementPercent: 50, benefitDeductions: 1000 })],
      tax: tx,
    })
    const b = validateBudget(heavy)
    expect(b.valid).toBe(false)
  })

  it('needs at least one income amount', () => {
    const result = validateBudget(blankBudget(NOW))
    expect(result.valid).toBe(false)
  })
})
