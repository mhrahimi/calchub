import { Download, Home, Plus, Trash2 } from 'lucide-react'
import { BUDGET_CATEGORIES, KIND_LABELS, categoryMeta } from '@/calculators/finance/budget/categories'
import { monthlyAmount, PERIOD_OPTIONS } from '@/calculators/finance/budget/periods'
import type { BudgetExpense, BudgetInput, BudgetKind, CategoryId } from '@/calculators/finance/budget/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { formatCurrency } from '@/utils/currency'
import { addExpense, addLoanDetails, applyLabel, changeCategory, hasLoan, removeExpense, updateExpense } from './edit'
import { LoanEditor } from './LoanEditor'

interface Props {
  input: BudgetInput
  errors: Record<string, string>
  update: (change: (input: BudgetInput) => BudgetInput) => void
  loanCountry: 'US' | 'CA'
  onImportMortgage: (expenseId: string) => void
}

const CATEGORY_OPTIONS = BUDGET_CATEGORIES.map((category) => ({ value: category.id, label: category.label }))
const KIND_OPTIONS = (Object.keys(KIND_LABELS) as BudgetKind[]).map((kind) => ({ value: kind, label: KIND_LABELS[kind] }))

function ExpenseRow({ expense, index, errors, update, loanCountry, canAddLoan, onImportMortgage }: Omit<Props, 'input'> & { expense: BudgetExpense; index: number; canAddLoan: boolean }) {
  const key = `expenses.${index}`
  const idBase = `expense-${expense.id}`
  const patch = (change: Partial<BudgetExpense>) => update((input) => updateExpense(input, expense.id, change))
  const name = expense.label.trim() || categoryMeta(expense.category).label
  const monthly = monthlyAmount(expense.amount, expense.period)
  return (
    <li>
      <div role="group" aria-label={`Spending ${index + 1}: ${name}`} className="rounded-xl border border-border bg-white p-3 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Select
            id={`${idBase}-category`}
            label="Category"
            value={expense.category}
            onChange={(category) => update((input) => changeCategory(input, expense.id, category as CategoryId))}
            options={CATEGORY_OPTIONS}
          />
          <div>
            <Input
              id={`${idBase}-label`}
              label="Name"
              list={`${idBase}-suggestions`}
              value={expense.label}
              maxLength={80}
              placeholder={categoryMeta(expense.category).suggestions[0]?.label}
              onChange={(event) => update((input) => applyLabel(input, expense.id, event.target.value))}
              error={errors[`${key}.label`]}
            />
            <datalist id={`${idBase}-suggestions`}>
              {categoryMeta(expense.category).suggestions.map((suggestion) => (
                <option key={suggestion.label} value={suggestion.label} />
              ))}
            </datalist>
          </div>
          <div>
            <Input
              id={`${idBase}-amount`}
              label="Amount"
              prefix="$"
              grouped
              value={expense.amount}
              onValueChange={(amount) => patch({ amount })}
              error={errors[`${key}.amount`]}
            />
            {expense.period !== 'monthly' && expense.amount > 0 && (
              <p className="text-xs text-text-muted mt-1">About {formatCurrency(monthly)} a month</p>
            )}
          </div>
          <Select
            id={`${idBase}-period`}
            label="How often"
            value={expense.period}
            onChange={(period) => patch({ period: period as BudgetExpense['period'] })}
            options={PERIOD_OPTIONS}
          />
          <Select
            id={`${idBase}-kind`}
            label="Type"
            value={expense.kind}
            onChange={(kind) => patch({ kind: kind as BudgetKind })}
            options={KIND_OPTIONS}
          />
        </div>
        {expense.category === 'housing' && !expense.loan && canAddLoan && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => update((input) => addLoanDetails(input, expense.id, loanCountry))}>
              <Home className="w-4 h-4 mr-2" aria-hidden="true" />
              Add mortgage details (optional)
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => onImportMortgage(expense.id)}>
              <Download className="w-4 h-4 mr-2" aria-hidden="true" />
              Import from saved mortgage
            </Button>
          </div>
        )}
        {expense.loan?.sourceName && <p className="text-xs text-text-muted">Mortgage details imported from “{expense.loan.sourceName}”.</p>}
        {expense.loan && <LoanEditor expense={expense} index={index} errors={errors} update={update} onImport={() => onImportMortgage(expense.id)} />}
        <Button type="button" variant="ghost" size="sm" onClick={() => update((input) => removeExpense(input, expense.id))} aria-label={`Remove ${name}`}>
          <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
          Remove
        </Button>
      </div>
    </li>
  )
}

export function ExpenseEditor({ input, errors, update, loanCountry, onImportMortgage }: Props) {
  const canAddLoan = !hasLoan(input)
  return (
    <div className="space-y-3">
      {input.expenses.length === 0 ? (
        <p className="text-sm text-text-muted">Nothing here yet. Add the things you spend on, or save toward, below.</p>
      ) : (
        <ul className="space-y-3" aria-label="Spending">
          {input.expenses.map((expense, index) => (
            <ExpenseRow key={expense.id} expense={expense} index={index} errors={errors} update={update} loanCountry={loanCountry} canAddLoan={canAddLoan} onImportMortgage={onImportMortgage} />
          ))}
        </ul>
      )}
      {input.expenses.length < 200 && (
        <div role="group" aria-label="Add spending by category" className="space-y-2">
          <p className="text-sm font-medium text-text-primary">Add spending</p>
          <div className="flex flex-wrap gap-2">
            {BUDGET_CATEGORIES.map((category) => (
              <button
                key={category.id}
                type="button"
                className="inline-flex items-center gap-1 min-h-11 px-3 rounded-full border border-border bg-white text-sm text-text-secondary hover:border-primary hover:text-primary"
                onClick={() => update((current) => addExpense(current, category.id))}
              >
                <Plus className="w-3.5 h-3.5" aria-hidden="true" />
                {category.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
