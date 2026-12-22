import type { BudgetKind, BudgetPeriod, CategoryId } from './types'

export interface CategorySuggestion {
  label: string
  kind?: BudgetKind
  period?: BudgetPeriod
}

export interface CategoryMeta {
  id: CategoryId
  label: string
  /** Default type for new lines in this category. */
  kind: BudgetKind
  suggestions: CategorySuggestion[]
}

export const BUDGET_CATEGORIES: CategoryMeta[] = [
  {
    id: 'housing',
    label: 'Housing',
    kind: 'need',
    suggestions: [
      { label: 'Rent' },
      { label: 'Mortgage' },
      { label: 'Property tax', period: 'yearly' },
      { label: 'Home insurance', period: 'yearly' },
      { label: 'HOA / strata' },
      { label: 'Maintenance', kind: 'need' },
    ],
  },
  {
    id: 'utilities',
    label: 'Utilities',
    kind: 'need',
    suggestions: [{ label: 'Electricity' }, { label: 'Gas / heat' }, { label: 'Water' }, { label: 'Internet' }, { label: 'Phone' }],
  },
  {
    id: 'food',
    label: 'Food',
    kind: 'need',
    suggestions: [{ label: 'Groceries', period: 'weekly' }, { label: 'Dining out', kind: 'want', period: 'weekly' }, { label: 'Coffee and takeout', kind: 'want' }],
  },
  {
    id: 'transport',
    label: 'Transportation',
    kind: 'need',
    suggestions: [{ label: 'Car payment' }, { label: 'Fuel', period: 'weekly' }, { label: 'Transit pass' }, { label: 'Parking and tolls' }, { label: 'Car maintenance', period: 'quarterly' }],
  },
  {
    id: 'insurance',
    label: 'Insurance',
    kind: 'need',
    suggestions: [{ label: 'Auto insurance', period: 'semiannual' }, { label: 'Health insurance' }, { label: 'Life insurance', period: 'yearly' }, { label: 'Renters insurance', period: 'yearly' }],
  },
  {
    id: 'health',
    label: 'Health',
    kind: 'need',
    suggestions: [{ label: 'Prescriptions' }, { label: 'Dental and vision', period: 'yearly' }, { label: 'Therapy and care' }],
  },
  {
    id: 'debt',
    label: 'Debt payments',
    kind: 'need',
    suggestions: [{ label: 'Credit card minimum' }, { label: 'Student loan' }, { label: 'Personal loan' }],
  },
  {
    id: 'family',
    label: 'Family and pets',
    kind: 'need',
    suggestions: [{ label: 'Childcare' }, { label: 'School and activities' }, { label: 'Pet care' }],
  },
  {
    id: 'subscriptions',
    label: 'Subscriptions',
    kind: 'want',
    suggestions: [{ label: 'Streaming' }, { label: 'Music' }, { label: 'Software and apps' }, { label: 'Gym' }, { label: 'Membership', period: 'yearly' }],
  },
  {
    id: 'lifestyle',
    label: 'Lifestyle',
    kind: 'want',
    suggestions: [{ label: 'Entertainment' }, { label: 'Shopping' }, { label: 'Hobbies' }, { label: 'Personal care' }],
  },
  {
    id: 'travel',
    label: 'Travel',
    kind: 'want',
    suggestions: [{ label: 'Vacation', period: 'yearly' }, { label: 'Weekend trips', period: 'quarterly' }],
  },
  {
    id: 'giving',
    label: 'Gifts and giving',
    kind: 'want',
    suggestions: [{ label: 'Gifts', period: 'yearly' }, { label: 'Donations' }, { label: 'Holidays', period: 'yearly' }],
  },
  {
    id: 'savings',
    label: 'Saving and investing',
    kind: 'saving',
    suggestions: [
      { label: 'Emergency fund' },
      { label: 'Brokerage account' },
      { label: 'Roth IRA / TFSA' },
      { label: 'Education fund' },
      { label: 'Vacation fund' },
    ],
  },
  { id: 'other', label: 'Other', kind: 'need', suggestions: [{ label: 'Miscellaneous', kind: 'want' }] },
]

export function categoryMeta(id: CategoryId): CategoryMeta {
  return BUDGET_CATEGORIES.find((category) => category.id === id) ?? BUDGET_CATEGORIES[BUDGET_CATEGORIES.length - 1]
}

export const KIND_LABELS: Record<BudgetKind, string> = { need: 'Need', want: 'Want', saving: 'Saving' }

export const SPLIT_PRESETS: Record<'50-30-20' | '60-20-20' | '70-20-10', { needs: number; wants: number; savings: number; label: string }> = {
  '50-30-20': { needs: 50, wants: 30, savings: 20, label: '50 / 30 / 20' },
  '60-20-20': { needs: 60, wants: 20, savings: 20, label: '60 / 20 / 20' },
  '70-20-10': { needs: 70, wants: 20, savings: 10, label: '70 / 20 / 10' },
}
