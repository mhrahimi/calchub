import { describe, expect, it } from 'vitest'
import type { SavedCalculation } from '@/calculators/types'
import { calculateAmortization } from '@/calculators/finance/amortization/calculate'
import type { AmortizationInput } from '@/calculators/finance/amortization/types'
import { calculateBudget } from '@/calculators/finance/budget/calculate'
import { blankBudget, exampleBudget } from '@/calculators/finance/budget/defaults'
import { computeHouseholdIncome } from '@/calculators/finance/budget/income'
import { validateBudget } from '@/calculators/finance/budget/validation'
import { calculateCompoundInterest } from '@/calculators/finance/compoundInterest/calculate'
import type { CompoundInterestInput } from '@/calculators/finance/compoundInterest/types'
import { calculateInvestment } from '@/calculators/finance/investment/calculate'
import type { InvestmentInput } from '@/calculators/finance/investment/types'
import { calculateLoan } from '@/calculators/finance/loan/calculate'
import type { LoanInput } from '@/calculators/finance/loan/types'
import { calculateMortgage } from '@/calculators/finance/mortgage/calculate'
import type { MortgageInput } from '@/calculators/finance/mortgage/types'
import { calculateSalary } from '@/calculators/finance/salary/calculate'
import type { SalaryInput } from '@/calculators/finance/salary/types'
import {
  addImportedIncome,
  applyMortgageImport,
  importCandidates,
  investmentFromSaved,
  mortgageFromSaved,
  salaryToIncome,
} from './importSaved'

const NOW = new Date(2026, 5, 15)

function saved(calculatorId: string, name: string, inputs: unknown, results: unknown): SavedCalculation {
  return {
    id: `${calculatorId}-${name}`,
    calculatorId,
    name,
    inputs,
    results,
    createdAt: '2026-03-10T12:00:00.000Z',
    updatedAt: '2026-03-10T12:00:00.000Z',
    settingsVersion: 1,
  }
}

const salaryInput: SalaryInput = {
  amount: 3500,
  fromFrequency: 'biweekly',
  toFrequency: 'annual',
  hoursPerWeek: 40,
  country: 'US',
  jurisdictionId: 'california',
  filingStatus: 'married_joint',
  pretaxRetirement: 9100,
  pretaxDeductions: 2600,
  taxYear: 2026,
}

describe('importing saved salary', () => {
  it('creates a gross income that matches the salary calculator', () => {
    const record = saved('salary', 'My job', salaryInput, calculateSalary(salaryInput))
    const imported = salaryToIncome(record)
    expect(imported.income).toMatchObject({ label: 'My job', amount: 3500, period: 'biweekly', basis: 'gross', sourceName: 'My job' })
    expect(imported.income.retirementPercent).toBeCloseTo(10, 2)
    expect(imported.income.benefitDeductions).toBeCloseTo(100, 2)
    expect(imported.tax).toEqual({ country: 'US', jurisdictionId: 'california', filingStatus: 'married_joint', taxYear: 2026 })

    const household = computeHouseholdIncome([imported.income], imported.tax)
    expect(household.lines[0].takeHome).toBeCloseTo(calculateSalary(salaryInput).estimatedNetAnnual, 0)
  })

  it('turns daily pay into a yearly amount and keeps hourly hours', () => {
    const daily = { ...salaryInput, amount: 300, fromFrequency: 'daily' as const }
    const fromDaily = salaryToIncome(saved('salary', 'Daily', daily, calculateSalary(daily))).income
    expect(fromDaily.period).toBe('yearly')
    expect(fromDaily.amount).toBeCloseTo(calculateSalary(daily).annualGross, 0)

    const hourly = { ...salaryInput, amount: 40, fromFrequency: 'hourly' as const, hoursPerWeek: 30 }
    const fromHourly = salaryToIncome(saved('salary', 'Hourly', hourly, calculateSalary(hourly))).income
    expect(fromHourly).toMatchObject({ period: 'hourly', hoursPerWeek: 30 })
  })

  it('fills a blank income and adds to an existing budget', () => {
    const imported = salaryToIncome(saved('salary', 'My job', salaryInput, calculateSalary(salaryInput)))
    const blank = addImportedIncome(blankBudget(NOW), imported)
    expect(blank.incomes).toHaveLength(1)
    expect(blank.incomes[0].amount).toBe(3500)
    expect(validateBudget(blank).valid).toBe(true)

    const example = addImportedIncome(exampleBudget(NOW), imported)
    expect(example.incomes).toHaveLength(2)
    expect(example.tax?.jurisdictionId).toBe('california')
  })
})

const mortgageInput: MortgageInput = {
  country: 'US',
  homePrice: 500000,
  downPayment: 20,
  downPaymentIsPercent: true,
  interestRate: 6.25,
  termYears: 30,
  termMonths: 0,
  includeTaxesAndCosts: true,
  propertyTax: 6000,
  propertyTaxPeriod: 'annual',
  homeInsurance: 1500,
  hoa: 0,
  pmi: 0,
  otherCosts: 0,
  includeExtraPayments: true,
  monthlyExtraPayment: 200,
  startYear: 2024,
  startMonth: 4,
}

describe('importing saved mortgages and loans', () => {
  it('copies a saved mortgage with its payment, taxes and insurance, and loan terms', () => {
    const result = calculateMortgage(mortgageInput)
    const imported = mortgageFromSaved(saved('mortgage', 'House', mortgageInput, result), NOW)
    expect(imported.monthlyPayment).toBeCloseTo(result.totalMonthlyHousing, 2)
    expect(imported.loan).toMatchObject({
      basis: 'statement',
      country: 'US',
      rate: 6.25,
      loanAmount: 400000,
      termYears: 30,
      startYear: 2024,
      startMonth: 4,
      homeValue: 500000,
      extraMonthly: 200,
      escrowIncluded: true,
      sourceName: 'House',
    })
    expect(imported.loan!.escrow).toBeCloseTo(result.totalMonthlyHousing - result.principalAndInterest, 1)

    const budget = applyMortgageImport(exampleBudget(NOW), imported)
    const line = budget.expenses.find((expense) => expense.label === 'Mortgage')!
    expect(line.amount).toBe(imported.monthlyPayment)
    expect(line.loan?.loanAmount).toBe(400000)
    expect(validateBudget(budget).valid).toBe(true)
    expect(calculateBudget(budget).mortgage?.homeValue).toBe(500000)
  })

  it('copies a saved amortization schedule', () => {
    const input: AmortizationInput = { principal: 250000, interestRate: 5, term: 25, termUnit: 'years', paymentFrequency: 'monthly', startDate: '2023-02-01', extraPayment: 100, extraFrequency: 'every' }
    const result = calculateAmortization(input)
    const imported = mortgageFromSaved(saved('amortization', 'Schedule', input, result), NOW)
    expect(imported.monthlyPayment).toBeCloseTo(result.payment, 2)
    const beforeJune = result.schedule.filter((row) => row.date && row.date < '2026-06-01').at(-1)!
    expect(imported.loan).toMatchObject({ basis: 'statement', loanAmount: 250000, rate: 5, termYears: 25, startYear: 2023, startMonth: 2, extraMonthly: 100, country: 'US' })
    expect(imported.loan!.balance).toBeCloseTo(beforeJune.balance, 2)
    const added = applyMortgageImport({ ...blankBudget(NOW), expenses: [] }, imported)
    expect(added.expenses).toHaveLength(1)
    expect(added.expenses[0]).toMatchObject({ category: 'housing', label: 'Mortgage' })
    const budget = applyMortgageImport(exampleBudget(NOW), imported)
    expect(validateBudget(budget).valid).toBe(true)
  })

  it('copies a standard loan as a mortgage and an auto loan as a car payment', () => {
    const input: LoanInput = { mode: 'standard', loanAmount: 300000, interestRate: 4.5, term: 20, termUnit: 'years', paymentFrequency: 'monthly' }
    const result = calculateLoan(input)
    const imported = mortgageFromSaved(saved('loan', 'Loan', input, result), NOW)
    // Saved in March 2026, so payments from March to May have reduced the balance by June.
    const beforeJune = (result.schedule as Array<{ date?: string; balance: number }>).filter((row) => row.date && row.date < '2026-06-01').at(-1)!
    expect(imported.loan).toMatchObject({ basis: 'statement', loanAmount: 300000, rate: 4.5, termYears: 20 })
    expect(imported.loan!.balance).toBeCloseTo(beforeJune.balance, 2)
    expect(imported.loan!.balance!).toBeLessThan(300000)
    expect(imported.monthlyPayment).toBeCloseTo(result.payment, 2)

    const auto: LoanInput = { mode: 'auto', vehiclePrice: 30000, cashDown: 5000, interestRate: 7, term: 5, termUnit: 'years', paymentFrequency: 'monthly' }
    const car = mortgageFromSaved(saved('loan', 'Car', auto, calculateLoan(auto)), NOW)
    expect(car.loan).toBeUndefined()
    expect(car.category).toBe('transport')
    expect(car.note).toMatch(/auto loan/)
    const budget = applyMortgageImport(exampleBudget(NOW), car)
    expect(budget.expenses[budget.expenses.length - 1]).toMatchObject({ category: 'transport', label: 'Car loan' })
  })

  it('replaces loan details on the chosen housing line and keeps one loan', () => {
    const result = calculateMortgage(mortgageInput)
    const imported = mortgageFromSaved(saved('mortgage', 'House', mortgageInput, result), NOW)
    const example = exampleBudget(NOW)
    const utilities = example.expenses[1]
    const budget = applyMortgageImport({ ...example, expenses: example.expenses.map((e) => (e.id === utilities.id ? { ...e, category: 'housing' as const } : e)) }, imported, utilities.id)
    expect(budget.expenses.filter((expense) => expense.loan)).toHaveLength(1)
    expect(budget.expenses.find((expense) => expense.loan)?.id).toBe(utilities.id)
  })
})

describe('importing saved investments', () => {
  it('copies an investment calculation', () => {
    const input: InvestmentInput = {
      solveFor: 'fv',
      startingInvestment: 25000,
      periodicContribution: 500,
      contributionFrequency: 'monthly',
      contributionTiming: 'end',
      returnRate: 6,
      period: 15,
      periodUnit: 'years',
    }
    const investment = investmentFromSaved(saved('investment', 'Brokerage', input, calculateInvestment(input)))
    expect(investment).toMatchObject({ enabled: true, currentAmount: 25000, returnRate: 6, years: 15, contributions: 'custom', monthlyContribution: 500, sourceName: 'Brokerage' })
  })

  it('uses solved values and converts yearly contributions to monthly', () => {
    const input: InvestmentInput = {
      solveFor: 'rate',
      startingInvestment: 10000,
      periodicContribution: 1200,
      contributionFrequency: 'annual',
      contributionTiming: 'end',
      returnRate: 0,
      period: 120,
      periodUnit: 'months',
      targetValue: 30000,
    }
    const result = calculateInvestment(input)
    const investment = investmentFromSaved(saved('investment', 'Solved', input, result))
    expect(investment.returnRate).toBeCloseTo(result.solvedValue, 4)
    expect(investment.monthlyContribution).toBe(100)
    expect(investment.years).toBe(10)
  })

  it('copies compound interest with its inflation setting', () => {
    const input: CompoundInterestInput = {
      principal: 8000,
      interestRate: 5.5,
      duration: 8,
      durationUnit: 'years',
      compoundingFrequency: 'monthly',
      contribution: 200,
      contributionFrequency: 'monthly',
      contributionTiming: 'end',
      continuous: false,
      adjustForInflation: true,
      inflationRate: 3,
    }
    const investment = investmentFromSaved(saved('compound-interest', 'Savings', input, calculateCompoundInterest(input)))
    expect(investment).toMatchObject({ currentAmount: 8000, returnRate: 5.5, years: 8, monthlyContribution: 200, contributions: 'custom', adjustForInflation: true, inflationRate: 3 })
    const budget = { ...exampleBudget(NOW), investment }
    expect(validateBudget(budget).valid).toBe(true)
    expect(calculateBudget(budget).investment?.adjustedForInflation).toBe(true)
  })
})

describe('listing saved calculations for import', () => {
  it('lists only matching calculators and marks unreadable ones as unavailable', () => {
    const records = [
      saved('salary', 'My job', salaryInput, calculateSalary(salaryInput)),
      saved('mortgage', 'House', mortgageInput, calculateMortgage(mortgageInput)),
      saved('loan', 'Broken', {}, {}),
      saved('investment', 'Brokerage', { startingInvestment: 1000, returnRate: 5 }, {}),
      saved('budget', 'Budget', {}, {}),
    ]
    expect(importCandidates(records, 'income').map((item) => item.name)).toEqual(['My job'])
    const mortgages = importCandidates(records, 'mortgage')
    expect(mortgages.map((item) => item.name)).toEqual(['House', 'Broken'])
    expect(mortgages[1].unavailable).toBeTruthy()
    expect(mortgages[0].calculatorName).toBe('Mortgage')
    expect(importCandidates(records, 'investment').map((item) => item.name)).toEqual(['Brokerage'])
  })

  it('matches the payoff of the saved mortgage, including yearly extra payments', () => {
    const input: MortgageInput = { ...mortgageInput, includeExtraPayments: true, monthlyExtraPayment: undefined, extraPayment: 1200, extraFrequency: 'yearly', startYear: 2020, startMonth: 1 }
    const result = calculateMortgage(input)
    const budget = applyMortgageImport(exampleBudget(NOW), mortgageFromSaved(saved('mortgage', 'House', input, result), NOW))
    const mortgage = calculateBudget(budget).mortgage!
    expect(budget.expenses.find((expense) => expense.loan)?.loan?.extraMonthly).toBe(100)
    const [year, month] = result.payoffDate!.split('-').map(Number)
    expect(mortgage.payoffDate).toBe(`${['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][month - 1]} ${year}`)
  })

  it('adds a mortgage that is already paid off as a housing payment without loan details', () => {
    const input: MortgageInput = { ...mortgageInput, termYears: 5, startYear: 2015, startMonth: 1, includeExtraPayments: false }
    const imported = mortgageFromSaved(saved('mortgage', 'Old', input, calculateMortgage(input)), NOW)
    expect(imported.loan).toBeUndefined()
    expect(imported.note).toMatch(/already paid off/)
    const budget = applyMortgageImport(blankBudget(NOW), imported)
    expect(budget.expenses.some((expense) => expense.loan)).toBe(false)
  })
})
