import type { BudgetExpense, BudgetInput, BudgetLoan } from '@/calculators/finance/budget/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Toggle } from '@/components/calculator/sections'
import { removeLoanDetails, updateLoan } from './edit'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']
const MONTH_OPTIONS = MONTHS.map((label, index) => ({ value: String(index + 1), label }))

interface Props {
  expense: BudgetExpense
  index: number
  errors: Record<string, string>
  update: (change: (input: BudgetInput) => BudgetInput) => void
  onImport?: () => void
}

export function LoanEditor({ expense, index, errors, update, onImport }: Props) {
  const loan = expense.loan!
  const key = `expenses.${index}.loan`
  const idBase = `loan-${expense.id}`
  const patch = (change: Partial<BudgetLoan>) => update((input) => updateLoan(input, expense.id, change))
  return (
    <div id={idBase} className="rounded-lg bg-surface-lighter p-3 space-y-3" role="group" aria-label="Mortgage details">
      <p className="text-sm text-text-secondary">
        Your payment above is the full monthly amount. These details show how much of it is interest, how much builds equity, and how that changes over time.
      </p>
      {errors[key] && <p role="alert" className="text-sm text-red-600">{errors[key]}</p>}
      <SegmentedControl
        label="Where the loan numbers come from"
        value={loan.basis}
        onChange={(basis) => patch({ basis })}
        options={[
          { value: 'statement', label: 'My statement' },
          { value: 'original', label: 'Original loan terms' },
        ]}
      />
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Select
          id={`${idBase}-country`}
          label="Country"
          value={loan.country}
          onChange={(country) => patch({ country: country as 'US' | 'CA' })}
          options={[
            { value: 'US', label: 'United States' },
            { value: 'CA', label: 'Canada' },
          ]}
        />
        <Input
          id={`${idBase}-rate`}
          label="Interest rate"
          type="number"
          suffix="%"
          value={loan.rate}
          onValueChange={(rate) => patch({ rate })}
          error={errors[`${key}.rate`]}
        />
        {loan.basis === 'statement' ? (
          <>
            <Input
              id={`${idBase}-balance`}
              label="Balance you owe now"
              prefix="$"
              grouped
              hint="From your latest statement."
              value={loan.balance ?? 0}
              onValueChange={(balance) => patch({ balance })}
              error={errors[`${key}.balance`]}
            />
            <div className="space-y-2">
              <Toggle
                checked={Boolean(loan.escrowIncluded)}
                onChange={(escrowIncluded) => patch({ escrowIncluded })}
                label="My payment includes property tax and insurance"
              />
              {loan.escrowIncluded && (
                <Input
                  id={`${idBase}-escrow`}
                  label="Property tax and insurance per month"
                  prefix="$"
                  grouped
                  value={loan.escrow ?? 0}
                  onValueChange={(escrow) => patch({ escrow })}
                  error={errors[`${key}.escrow`]}
                />
              )}
            </div>
          </>
        ) : (
          <>
            <Input
              id={`${idBase}-amount`}
              label="Amount you borrowed"
              prefix="$"
              grouped
              value={loan.loanAmount ?? 0}
              onValueChange={(loanAmount) => patch({ loanAmount })}
              error={errors[`${key}.loanAmount`]}
            />
            <Input
              id={`${idBase}-term`}
              label="Loan term (years)"
              type="number"
              value={loan.termYears ?? 30}
              onValueChange={(termYears) => patch({ termYears })}
              error={errors[`${key}.termYears`]}
            />
            <Select
              id={`${idBase}-start-month`}
              label="First payment month"
              value={String(loan.startMonth ?? 1)}
              onChange={(value) => patch({ startMonth: Number(value) })}
              options={MONTH_OPTIONS}
              error={errors[`${key}.startMonth`]}
            />
            <Input
              id={`${idBase}-start-year`}
              label="First payment year"
              type="number"
              value={loan.startYear ?? new Date().getFullYear()}
              onValueChange={(startYear) => patch({ startYear })}
              error={errors[`${key}.startYear`]}
            />
          </>
        )}
      </div>
      <details open={Boolean(loan.homeValue || loan.extraMonthly)}>
        <summary className="cursor-pointer text-sm font-medium text-primary min-h-11 flex items-center">Equity and extra payments (optional)</summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
          <Input
            id={`${idBase}-home-value`}
            label="Home value today"
            prefix="$"
            grouped
            value={loan.homeValue ?? 0}
            onValueChange={(homeValue) => patch({ homeValue })}
            error={errors[`${key}.homeValue`]}
          />
          <Input
            id={`${idBase}-appreciation`}
            label="Yearly change in home value"
            type="number"
            suffix="%"
            hint="Use 0 if you would rather not count on price growth."
            value={loan.appreciation ?? 0}
            onValueChange={(appreciation) => patch({ appreciation })}
            error={errors[`${key}.appreciation`]}
          />
          <Input
            id={`${idBase}-extra`}
            label="Extra principal each month"
            prefix="$"
            grouped
            hint="Paid on top of your regular payment."
            value={loan.extraMonthly ?? 0}
            onValueChange={(extraMonthly) => patch({ extraMonthly })}
            error={errors[`${key}.extraMonthly`]}
          />
        </div>
      </details>
      <div className="flex flex-wrap gap-2">
        {onImport && (
          <Button type="button" variant="ghost" size="sm" onClick={onImport}>
            Import from saved mortgage
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={() => update((input) => removeLoanDetails(input, expense.id))}>
          Remove mortgage details
        </Button>
      </div>
    </div>
  )
}
