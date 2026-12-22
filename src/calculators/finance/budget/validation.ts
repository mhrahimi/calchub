import { z } from 'zod'
import { getRegionalConfig } from '@/tax/registry'
import { formatCurrency } from '@/utils/currency'
import { deductionPeriodsPerYear, incomeAnnual, monthlyAmount } from './periods'
import { monthlyInterestOn, monthsToPayOff, loanMonthlyRate } from './mortgage'
import type { BudgetInput } from './types'

const money = z.number().finite('Enter a number').min(0, 'Amount cannot be negative').max(1e9, 'Enter an amount of 1 billion or less')
const percent = z.number().finite('Enter a number').min(0, 'Percent cannot be negative').max(100, 'Percent cannot be more than 100')
const period = z.enum(['hourly', 'weekly', 'biweekly', 'semimonthly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'yearly'])
const expensePeriod = z.enum(['weekly', 'biweekly', 'semimonthly', 'monthly', 'bimonthly', 'quarterly', 'semiannual', 'yearly'])
const category = z.enum(['housing', 'utilities', 'food', 'transport', 'insurance', 'health', 'debt', 'family', 'subscriptions', 'lifestyle', 'travel', 'giving', 'savings', 'other'])
const optionalNumber = (schema: z.ZodNumber) => schema.optional()

const incomeSchema = z.object({
  id: z.string().min(1),
  label: z.string().max(80, 'Use 80 characters or fewer'),
  amount: money,
  period,
  basis: z.enum(['takehome', 'gross']),
  earner: z.enum(['you', 'partner']).optional(),
  hoursPerWeek: optionalNumber(z.number().finite().min(0, 'Hours cannot be negative').max(168, 'A week has 168 hours')),
  retirementPercent: optionalNumber(percent),
  benefitDeductions: optionalNumber(money),
  matchPercent: optionalNumber(percent),
  matchCapPercent: optionalNumber(percent),
  sourceName: z.string().max(200).optional(),
})

const loanSchema = z.object({
  basis: z.enum(['statement', 'original']),
  country: z.enum(['US', 'CA']),
  rate: z.number().finite('Enter a rate').min(0, 'Rate cannot be negative').max(100, 'Enter a rate of 100% or less'),
  balance: optionalNumber(money),
  escrowIncluded: z.boolean().optional(),
  escrow: optionalNumber(money),
  loanAmount: optionalNumber(money),
  termYears: optionalNumber(z.number().finite().min(1, 'Use at least 1 year').max(50, 'Use 50 years or fewer')),
  startYear: optionalNumber(z.number().int().min(1900).max(2200)),
  startMonth: optionalNumber(z.number().int().min(1).max(12)),
  homeValue: optionalNumber(money),
  appreciation: optionalNumber(z.number().finite().min(-50, 'Use -50% or more').max(50, 'Use 50% or less')),
  extraMonthly: optionalNumber(money),
  sourceName: z.string().max(200).optional(),
})

const returnRate = z.number().finite('Enter a return').min(-50, 'Use -50% or more').max(50, 'Use 50% or less')

const investmentSchema = z.object({
  enabled: z.boolean(),
  currentAmount: z.number(),
  returnRate: z.number(),
  adjustForInflation: z.boolean(),
  inflationRate: z.number(),
  years: z.number(),
  contributions: z.enum(['budget', 'custom', 'none']),
  monthlyContribution: optionalNumber(z.number()),
  lowReturn: optionalNumber(z.number()),
  highReturn: optionalNumber(z.number()),
  sourceName: z.string().max(200).optional(),
})

const expenseSchema = z.object({
  id: z.string().min(1),
  category,
  label: z.string().max(80, 'Use 80 characters or fewer'),
  amount: money,
  period: expensePeriod,
  kind: z.enum(['need', 'want', 'saving']),
  loan: loanSchema.optional(),
})

export const budgetSchema = z.object({
  incomes: z.array(incomeSchema).min(1, 'Add at least one income').max(12, 'Use 12 incomes or fewer'),
  expenses: z.array(expenseSchema).max(200, 'Use 200 lines or fewer'),
  tax: z
    .object({
      country: z.enum(['US', 'CA']),
      jurisdictionId: z.string(),
      filingStatus: z.enum(['single', 'married_joint', 'married_separate', 'head_of_household', 'qualifying_surviving_spouse']),
      taxYear: z.number().int(),
    })
    .optional(),
  options: z.object({
    display: z.enum(['monthly', 'yearly', 'weekly', 'paycheck']),
    split: z.enum(['50-30-20', '60-20-20', '70-20-10', 'custom']),
    targetNeeds: percent,
    targetWants: percent,
    targetSavings: percent,
    emergencyFund: money,
    showLines: z.boolean(),
  }),
  investment: investmentSchema.optional(),
  asOfYear: z.number().int().min(1900).max(2200),
  asOfMonth: z.number().int().min(1).max(12),
})

export function validateBudget(input: BudgetInput) {
  const parsed = budgetSchema.safeParse(input)
  if (!parsed.success) {
    const errors: Record<string, string> = {}
    for (const issue of parsed.error.errors) {
      const key = issue.path.map(String).join('.')
      if (key && !errors[key]) errors[key] = issue.message
      else if (!key && !errors.form) errors.form = issue.message
    }
    return { valid: false as const, errors }
  }

  const errors: Record<string, string> = {}
  const data = parsed.data as BudgetInput

  if (!data.incomes.some((income) => income.amount > 0)) errors['incomes.0.amount'] = 'Enter at least one income'

  data.incomes.forEach((income, index) => {
    if (income.period === 'hourly' && !(income.hoursPerWeek && income.hoursPerWeek > 0)) {
      errors[`incomes.${index}.hoursPerWeek`] = 'Enter the hours you work in a week'
    }
    if (income.basis === 'gross') {
      const gross = incomeAnnual(income)
      const deductions = gross * ((income.retirementPercent ?? 0) / 100) + (income.benefitDeductions ?? 0) * deductionPeriodsPerYear(income)
      if (deductions > gross + 0.005) {
        errors[`incomes.${index}.benefitDeductions`] = 'Retirement and benefit deductions cannot be more than gross pay'
      }
    }
  })

  const hasGross = data.incomes.some((income) => income.basis === 'gross' && income.amount > 0)
  if (hasGross) {
    if (!data.tax) {
      errors['tax.jurisdictionId'] = 'Choose where you live to estimate take-home pay'
    } else {
      try {
        getRegionalConfig(data.tax.country, data.tax.jurisdictionId, data.tax.taxYear)
      } catch (error) {
        const message = error instanceof Error ? error.message : 'Choose a state or province'
        errors[message.startsWith('Tax year') ? 'tax.taxYear' : 'tax.jurisdictionId'] = message
      }
    }
  }

  let loanIndex = -1
  data.expenses.forEach((expense, index) => {
    if (!expense.loan) return
    if (loanIndex >= 0) {
      errors[`expenses.${index}.loan`] = 'Only one loan can have details. Remove them from the other line.'
      return
    }
    loanIndex = index
    if (expense.category !== 'housing') {
      errors[`expenses.${index}.loan`] = 'Loan details are for housing lines'
      return
    }
    const loan = expense.loan
    const payment = monthlyAmount(expense.amount, expense.period)
    if (payment <= 0) {
      errors[`expenses.${index}.amount`] = 'Enter the payment to see principal and interest'
      return
    }
    if (loan.basis === 'statement') {
      if (!(loan.balance && loan.balance > 0)) {
        errors[`expenses.${index}.loan.balance`] = 'Enter the balance you owe'
        return
      }
      const escrow = loan.escrowIncluded ? (loan.escrow ?? 0) : 0
      if (escrow >= payment) {
        errors[`expenses.${index}.loan.escrow`] = 'Taxes and insurance must be less than the payment'
        return
      }
      const principalAndInterest = payment - escrow
      const interest = monthlyInterestOn(loan.balance, loan)
      if (principalAndInterest <= interest + 0.005) {
        errors[`expenses.${index}.amount`] = `The payment must be more than ${formatCurrency(interest)}, the interest this month`
        return
      }
      if (monthsToPayOff(loan.balance, loanMonthlyRate(loan), principalAndInterest) > 1200) {
        errors[`expenses.${index}.amount`] = 'At this payment the loan would take more than 100 years to repay'
      }
    } else {
      if (!(loan.loanAmount && loan.loanAmount > 0)) errors[`expenses.${index}.loan.loanAmount`] = 'Enter the amount you borrowed'
      if (!loan.termYears) errors[`expenses.${index}.loan.termYears`] = 'Enter the loan term'
      if (loan.startYear == null || loan.startMonth == null) errors[`expenses.${index}.loan.startMonth`] = 'Choose when the first payment was due'
    }
  })

  const investment = data.investment
  // A removed investment is kept so it can be added again, but its values no longer block the budget.
  if (investment?.enabled) {
    const checks: [string, z.ZodTypeAny][] = [
      ['currentAmount', money],
      ['returnRate', returnRate],
      ['inflationRate', z.number().finite('Enter an inflation rate').min(-10, 'Use -10% or more').max(30, 'Use 30% or less')],
      ['years', z.number().finite('Enter a number of years').int('Use whole years').min(1, 'Use at least 1 year').max(60, 'Use 60 years or fewer')],
      ['monthlyContribution', money],
      ['lowReturn', returnRate],
      ['highReturn', returnRate],
    ]
    for (const [key, schema] of checks) {
      const value = investment[key as keyof typeof investment]
      if (value === undefined) continue
      const checked = schema.safeParse(value)
      if (!checked.success) errors[`investment.${key}`] = checked.error.errors[0]?.message ?? 'Check this value'
    }
    if (investment.lowReturn != null && investment.highReturn != null && investment.lowReturn > investment.highReturn) {
      errors['investment.lowReturn'] = 'The lower return must not be above the higher return'
    }
  }

  if (Object.keys(errors).length > 0) return { valid: false as const, errors }
  return { valid: true as const, data }
}
