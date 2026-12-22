import { Download, Plus, Trash2 } from 'lucide-react'
import { defaultInvestment } from '@/calculators/finance/budget/defaults'
import type { BudgetInput, BudgetInvestment, InvestmentContributions } from '@/calculators/finance/budget/types'
import { Toggle } from '@/components/calculator/sections'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { formatCurrency } from '@/utils/currency'

interface Props {
  input: BudgetInput
  errors: Record<string, string>
  update: (change: (input: BudgetInput) => BudgetInput) => void
  /** Monthly amount the budget sets aside for saving, shown next to the contribution choice. */
  budgetMonthly: number | null
  onImport: () => void
}

const CONTRIBUTION_OPTIONS: { value: InvestmentContributions; label: string }[] = [
  { value: 'budget', label: 'From my budget' },
  { value: 'custom', label: 'Custom amount' },
  { value: 'none', label: 'None' },
]

export function InvestmentEditor({ input, errors, update, budgetMonthly, onImport }: Props) {
  const investment = input.investment
  const patch = (change: Partial<BudgetInvestment>) =>
    update((current) => ({ ...current, investment: { ...(current.investment ?? defaultInvestment()), ...change } }))

  if (!investment?.enabled) {
    return (
      <div className="space-y-3">
        <p className="text-sm text-text-muted">Add what you have invested today to see how it could grow, alongside when your mortgage is paid off.</p>
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" size="sm" onClick={() => update((current) => ({ ...current, investment: defaultInvestment(current.investment) }))}>
            <Plus className="w-4 h-4 mr-2" aria-hidden="true" />
            Add investments
          </Button>
          <Button type="button" variant="ghost" size="sm" onClick={onImport}>
            <Download className="w-4 h-4 mr-2" aria-hidden="true" />
            Import from saved investment
          </Button>
        </div>
      </div>
    )
  }

  const low = investment.lowReturn ?? investment.returnRate - 2
  const high = investment.highReturn ?? investment.returnRate + 2

  return (
    <div className="space-y-3" role="group" aria-label="Investments">
      {investment.sourceName && <p className="text-xs text-text-muted">Imported from “{investment.sourceName}”.</p>}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <Input
          id="budget-investment-amount"
          label="Amount invested today"
          prefix="$"
          grouped
          value={investment.currentAmount}
          onValueChange={(currentAmount) => patch({ currentAmount })}
          error={errors['investment.currentAmount']}
        />
        <Input
          id="budget-investment-return"
          label="Expected yearly return"
          type="number"
          suffix="%"
          signed
          allowSignedTyping
          value={investment.returnRate}
          onValueChange={(returnRate) => patch({ returnRate })}
          error={errors['investment.returnRate']}
        />
        <Input
          id="budget-investment-years"
          label="Years to project"
          type="number"
          value={investment.years}
          onValueChange={(years) => patch({ years })}
          error={errors['investment.years']}
        />
        <div className="space-y-2">
          <Toggle
            checked={investment.adjustForInflation}
            onChange={(adjustForInflation) => patch({ adjustForInflation })}
            label="Adjust for inflation"
            description="Show future values in today's money."
          />
          {investment.adjustForInflation && (
            <Input
              id="budget-investment-inflation"
              label="Yearly inflation"
              type="number"
              suffix="%"
              signed
              allowSignedTyping
              value={investment.inflationRate}
              onValueChange={(inflationRate) => patch({ inflationRate })}
              error={errors['investment.inflationRate']}
            />
          )}
        </div>
      </div>

      <div className="space-y-1.5">
        <span className="block text-sm font-medium text-text-primary">Monthly contributions</span>
        <SegmentedControl
          label="Monthly investment contributions"
          value={investment.contributions}
          onChange={(contributions) => patch({ contributions })}
          options={CONTRIBUTION_OPTIONS}
        />
        {investment.contributions === 'budget' && (
          <p className="text-xs text-text-muted">
            Uses your saving lines, pre-tax retirement and employer match{budgetMonthly != null ? `: ${formatCurrency(budgetMonthly)} a month` : ''}.
          </p>
        )}
        {investment.contributions === 'custom' && (
          <Input
            id="budget-investment-contribution"
            label="Contribution each month"
            prefix="$"
            grouped
            value={investment.monthlyContribution ?? 0}
            onValueChange={(monthlyContribution) => patch({ monthlyContribution })}
            error={errors['investment.monthlyContribution']}
          />
        )}
      </div>

      <details className="rounded-lg bg-surface-lighter px-3 py-2" open={Boolean(errors['investment.lowReturn'])}>
        <summary className="cursor-pointer text-sm font-medium text-primary min-h-11 flex items-center">Lower and higher returns (optional)</summary>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
          <Input
            id="budget-investment-low"
            label="Lower return"
            type="number"
            suffix="%"
            signed
            allowSignedTyping
            value={low}
            onValueChange={(lowReturn) => patch({ lowReturn })}
            error={errors['investment.lowReturn']}
          />
          <Input
            id="budget-investment-high"
            label="Higher return"
            type="number"
            suffix="%"
            signed
            allowSignedTyping
            value={high}
            onValueChange={(highReturn) => patch({ highReturn })}
            error={errors['investment.highReturn']}
          />
        </div>
      </details>

      <div className="flex flex-wrap gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onImport}>
          <Download className="w-4 h-4 mr-2" aria-hidden="true" />
          Import from saved investment
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={() => update((current) => ({ ...current, investment: current.investment ? { ...current.investment, enabled: false } : undefined }))}
        >
          <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
          Remove investments
        </Button>
      </div>
    </div>
  )
}
