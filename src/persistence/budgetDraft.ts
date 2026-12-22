import { budgetSchema } from '@/calculators/finance/budget/validation'
import type { BudgetInput } from '@/calculators/finance/budget/types'
import { getItem, removeItem, setItem } from './storage'

const KEY = 'budgetDraft'
const VERSION = 1

interface StoredDraft {
  version: number
  savedAt: string
  input: unknown
}

/** The budget being edited, kept on this device so a refresh does not lose it. */
export function saveBudgetDraft(input: BudgetInput): void {
  try {
    const draft: StoredDraft = { version: VERSION, savedAt: new Date().toISOString(), input }
    setItem(KEY, draft)
  } catch {
    // Storage can be full or unavailable; the budget still works for this session.
  }
}

/**
 * Returns the saved draft when it is still a valid budget, moved to the current month. A draft that no longer
 * matches the model is ignored instead of breaking the page.
 */
export function loadBudgetDraft(now = new Date()): BudgetInput | null {
  const stored = getItem<StoredDraft | null>(KEY, null)
  if (!stored || stored.version !== VERSION) return null
  const parsed = budgetSchema.safeParse(stored.input)
  if (!parsed.success) return null
  return { ...(parsed.data as BudgetInput), asOfYear: now.getFullYear(), asOfMonth: now.getMonth() + 1 }
}

export function clearBudgetDraft(): void {
  try {
    removeItem(KEY)
  } catch {
    // Nothing to clear.
  }
}
