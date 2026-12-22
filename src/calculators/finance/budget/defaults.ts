import { SPLIT_PRESETS, categoryMeta } from './categories'
import type { BudgetExpense, BudgetIncome, BudgetInput, BudgetInvestment, BudgetOptions, CategoryId } from './types'

let counter = 0
export function newBudgetId(prefix = 'row'): string {
  counter += 1
  return `${prefix}-${Date.now().toString(36)}-${counter}-${Math.random().toString(36).slice(2, 6)}`
}

export function defaultOptions(): BudgetOptions {
  return {
    display: 'monthly',
    split: '50-30-20',
    targetNeeds: SPLIT_PRESETS['50-30-20'].needs,
    targetWants: SPLIT_PRESETS['50-30-20'].wants,
    targetSavings: SPLIT_PRESETS['50-30-20'].savings,
    emergencyFund: 0,
    showLines: false,
  }
}

export function newIncome(patch: Partial<BudgetIncome> = {}): BudgetIncome {
  return { id: newBudgetId('inc'), label: 'Paycheck', amount: 0, period: 'monthly', basis: 'takehome', ...patch }
}

export function newExpense(category: CategoryId, patch: Partial<BudgetExpense> = {}): BudgetExpense {
  return {
    id: newBudgetId('exp'),
    category,
    label: '',
    amount: 0,
    period: 'monthly',
    kind: categoryMeta(category).kind,
    ...patch,
  }
}

function currentMonth(now = new Date()) {
  return { asOfYear: now.getFullYear(), asOfMonth: now.getMonth() + 1 }
}

export function blankBudget(now = new Date()): BudgetInput {
  return { incomes: [newIncome()], expenses: [], options: defaultOptions(), ...currentMonth(now) }
}

/** A starting point with take-home pay and a mortgage payment. Everything else is optional detail. */
export function exampleBudget(now = new Date()): BudgetInput {
  return {
    incomes: [newIncome({ label: 'Paycheck', amount: 2417, period: 'biweekly' })],
    expenses: [
      newExpense('housing', { label: 'Mortgage', amount: 2318 }),
      newExpense('utilities', { label: 'Utilities', amount: 310 }),
      newExpense('food', { label: 'Groceries', amount: 165, period: 'weekly' }),
      newExpense('transport', { label: 'Car and fuel', amount: 420 }),
      newExpense('insurance', { label: 'Auto insurance', amount: 780, period: 'semiannual' }),
      newExpense('subscriptions', { label: 'Streaming', amount: 34 }),
      newExpense('lifestyle', { label: 'Fun money', amount: 250 }),
      newExpense('savings', { label: 'Emergency fund', amount: 300 }),
    ],
    options: defaultOptions(),
    ...currentMonth(now),
  }
}

export function defaultLoan(country: 'US' | 'CA', now = new Date()) {
  return {
    basis: 'statement' as const,
    country,
    rate: 6.5,
    balance: 380000,
    escrowIncluded: false,
    escrow: 0,
    loanAmount: 400000,
    termYears: 30,
    startYear: now.getFullYear() - 2,
    startMonth: now.getMonth() + 1,
    homeValue: 0,
    appreciation: 3,
    extraMonthly: 0,
  }
}

export function defaultInvestment(patch: Partial<BudgetInvestment> = {}): BudgetInvestment {
  return {
    enabled: true,
    currentAmount: 0,
    returnRate: 7,
    adjustForInflation: false,
    inflationRate: 2.5,
    years: 30,
    contributions: 'budget',
    monthlyContribution: 0,
    ...patch,
  }
}
