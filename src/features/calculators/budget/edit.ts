import { SPLIT_PRESETS, categoryMeta } from '@/calculators/finance/budget/categories'
import { defaultLoan, defaultOptions, newExpense, newIncome } from '@/calculators/finance/budget/defaults'
import type {
  BudgetExpense,
  BudgetIncome,
  BudgetInput,
  BudgetLoan,
  BudgetOptions,
  BudgetTaxProfile,
  CategoryId,
  SplitPreset,
} from '@/calculators/finance/budget/types'
import { defaultJurisdictionId } from '@/tax/guessJurisdiction'
import type { TaxCountry } from '@/tax/types'

export function defaultTaxProfile(country: TaxCountry, taxYear: number): BudgetTaxProfile {
  return { country, jurisdictionId: defaultJurisdictionId(country), filingStatus: 'single', taxYear }
}

export function addIncome(input: BudgetInput): BudgetInput {
  const next = input.incomes.length + 1
  return { ...input, incomes: [...input.incomes, newIncome({ label: next === 2 ? 'Partner paycheck' : `Income ${next}`, earner: next === 2 ? 'partner' : undefined })] }
}

export function updateIncome(input: BudgetInput, id: string, patch: Partial<BudgetIncome>): BudgetInput {
  return { ...input, incomes: input.incomes.map((income) => (income.id === id ? { ...income, ...patch } : income)) }
}

export function removeIncome(input: BudgetInput, id: string): BudgetInput {
  return { ...input, incomes: input.incomes.filter((income) => income.id !== id) }
}

/** Switch one income between an after-tax amount and a before-tax amount, creating a tax profile when needed. */
export function setIncomeBasis(input: BudgetInput, id: string, basis: BudgetIncome['basis'], country: TaxCountry, taxYear: number): BudgetInput {
  const next = updateIncome(input, id, { basis })
  if (basis === 'gross' && !next.tax) return { ...next, tax: defaultTaxProfile(country, taxYear) }
  return next
}

export function addExpense(input: BudgetInput, category: CategoryId): BudgetInput {
  return { ...input, expenses: [...input.expenses, newExpense(category)] }
}

export function updateExpense(input: BudgetInput, id: string, patch: Partial<BudgetExpense>): BudgetInput {
  return { ...input, expenses: input.expenses.map((expense) => (expense.id === id ? { ...expense, ...patch } : expense)) }
}

export function removeExpense(input: BudgetInput, id: string): BudgetInput {
  return { ...input, expenses: input.expenses.filter((expense) => expense.id !== id) }
}

/** Changing a category also resets the type to that category's usual one, unless the user already chose a different one. */
export function changeCategory(input: BudgetInput, id: string, category: CategoryId): BudgetInput {
  const current = input.expenses.find((expense) => expense.id === id)
  if (!current) return input
  const usual = categoryMeta(current.category).kind
  const kind = current.kind === usual ? categoryMeta(category).kind : current.kind
  return updateExpense(input, id, { category, kind, ...(category !== 'housing' ? { loan: undefined } : {}) })
}

/** Typing a familiar name such as "Groceries" fills in the usual period and type while the amount is still empty. */
export function applyLabel(input: BudgetInput, id: string, label: string): BudgetInput {
  const expense = input.expenses.find((item) => item.id === id)
  if (!expense) return input
  const suggestion = categoryMeta(expense.category).suggestions.find((item) => item.label.toLowerCase() === label.trim().toLowerCase())
  if (suggestion && expense.amount === 0) {
    return updateExpense(input, id, { label, period: suggestion.period ?? expense.period, kind: suggestion.kind ?? expense.kind })
  }
  return updateExpense(input, id, { label })
}

export function hasLoan(input: BudgetInput): boolean {
  return input.expenses.some((expense) => expense.loan)
}

export function addLoanDetails(input: BudgetInput, id: string, country: 'US' | 'CA', now = new Date()): BudgetInput {
  if (hasLoan(input)) return input
  return updateExpense(input, id, { loan: defaultLoan(country, now) })
}

export function updateLoan(input: BudgetInput, id: string, patch: Partial<BudgetLoan>): BudgetInput {
  const expense = input.expenses.find((item) => item.id === id)
  if (!expense?.loan) return input
  return updateExpense(input, id, { loan: { ...expense.loan, ...patch } })
}

export function removeLoanDetails(input: BudgetInput, id: string): BudgetInput {
  return updateExpense(input, id, { loan: undefined })
}

export function setSplit(options: BudgetOptions, split: SplitPreset): BudgetOptions {
  if (split === 'custom') return { ...options, split }
  const preset = SPLIT_PRESETS[split]
  return { ...options, split, targetNeeds: preset.needs, targetWants: preset.wants, targetSavings: preset.savings }
}

/** Editing a target by hand makes the split custom. */
export function setTarget(options: BudgetOptions, key: 'targetNeeds' | 'targetWants' | 'targetSavings', value: number): BudgetOptions {
  return { ...options, split: 'custom', [key]: value }
}

export function resetOptions(): BudgetOptions {
  return defaultOptions()
}

/** First housing line whose name suggests a mortgage and that has no loan details yet. */
export function mortgageCandidate(input: BudgetInput): BudgetExpense | undefined {
  if (hasLoan(input)) return undefined
  return input.expenses.find((expense) => expense.category === 'housing' && /mortgage/i.test(expense.label) && expense.amount > 0)
}
