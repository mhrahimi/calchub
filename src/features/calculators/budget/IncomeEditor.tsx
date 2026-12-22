import { Download, Plus, Trash2 } from 'lucide-react'
import { INCOME_PERIOD_OPTIONS } from '@/calculators/finance/budget/periods'
import type { BudgetIncome, BudgetInput } from '@/calculators/finance/budget/types'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import type { TaxCountry } from '@/tax/types'
import { addIncome, removeIncome, setIncomeBasis, updateIncome } from './edit'

interface Props {
  input: BudgetInput
  errors: Record<string, string>
  update: (change: (input: BudgetInput) => BudgetInput) => void
  country: TaxCountry
  taxYear: number
  onImport: () => void
}

function IncomeRow({ income, index, count, errors, update, country, taxYear }: Props & { income: BudgetIncome; index: number; count: number }) {
  const key = `incomes.${index}`
  const idBase = `income-${income.id}`
  const patch = (change: Partial<BudgetIncome>) => update((input) => updateIncome(input, income.id, change))
  const gross = income.basis === 'gross'
  const hourly = income.period === 'hourly'
  const name = income.label.trim() || `Income ${index + 1}`
  return (
    <li>
      <div role="group" aria-label={`Income ${index + 1}: ${name}`} className="rounded-xl border border-border bg-white p-3 space-y-3">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Input
            id={`${idBase}-label`}
            label="Name"
            value={income.label}
            maxLength={80}
            placeholder="Paycheck"
            onChange={(event) => patch({ label: event.target.value })}
            error={errors[`${key}.label`]}
          />
          <Input
            id={`${idBase}-amount`}
            label={gross ? 'Amount before tax' : 'Amount after tax'}
            prefix="$"
            grouped
            value={income.amount}
            onValueChange={(amount) => patch({ amount })}
            error={errors[`${key}.amount`]}
          />
          <Select
            id={`${idBase}-period`}
            label="How often"
            value={income.period}
            onChange={(period) => patch({ period: period as BudgetIncome['period'], ...(period === 'hourly' && !income.hoursPerWeek ? { hoursPerWeek: 40 } : {}) })}
            options={INCOME_PERIOD_OPTIONS}
          />
          <div className="space-y-1.5">
            <span className="block text-sm font-medium text-text-primary" id={`${idBase}-basis-label`}>Is this amount before or after tax?</span>
            <SegmentedControl
              label={`Income ${index + 1} amount type`}
              value={income.basis}
              onChange={(basis) => update((input) => setIncomeBasis(input, income.id, basis, country, taxYear))}
              options={[
                { value: 'takehome', label: 'After tax' },
                { value: 'gross', label: 'Before tax' },
              ]}
            />
          </div>
        </div>
        {income.sourceName && <p className="text-xs text-text-muted">Imported from “{income.sourceName}”.</p>}
        {hourly && (
          <Input
            id={`${idBase}-hours`}
            label="Hours per week"
            type="number"
            value={income.hoursPerWeek ?? 40}
            onValueChange={(hoursPerWeek) => patch({ hoursPerWeek })}
            error={errors[`${key}.hoursPerWeek`]}
          />
        )}
        {gross ? (
          <details className="rounded-lg bg-surface-lighter px-3 py-2" open={Boolean(income.retirementPercent || income.benefitDeductions || income.matchPercent || income.earner === 'partner')}>
            <summary className="cursor-pointer text-sm font-medium text-primary min-h-11 flex items-center">Pay details (optional)</summary>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pb-2">
              <Select
                id={`${idBase}-earner`}
                label="Whose pay is this?"
                value={income.earner ?? 'you'}
                onChange={(earner) => patch({ earner: earner as 'you' | 'partner' })}
                options={[
                  { value: 'you', label: 'Mine' },
                  { value: 'partner', label: 'My partner’s' },
                ]}
              />
              <Input
                id={`${idBase}-retirement`}
                label="Retirement contribution"
                type="number"
                suffix="%"
                hint="401(k), 403(b) or RRSP taken from pay before tax."
                value={income.retirementPercent ?? 0}
                onValueChange={(retirementPercent) => patch({ retirementPercent })}
                error={errors[`${key}.retirementPercent`]}
              />
              <Input
                id={`${idBase}-benefits`}
                label={hourly ? 'Benefit premiums per month' : 'Benefit premiums per paycheck'}
                prefix="$"
                grouped
                hint="Health insurance, HSA or FSA taken before tax."
                value={income.benefitDeductions ?? 0}
                onValueChange={(benefitDeductions) => patch({ benefitDeductions })}
                error={errors[`${key}.benefitDeductions`]}
              />
              <Input
                id={`${idBase}-match`}
                label="Employer match"
                type="number"
                suffix="%"
                hint="Share of your contribution your employer adds."
                value={income.matchPercent ?? 0}
                onValueChange={(matchPercent) => patch({ matchPercent })}
                error={errors[`${key}.matchPercent`]}
              />
              <Input
                id={`${idBase}-match-cap`}
                label="Match applies up to (% of pay)"
                type="number"
                suffix="%"
                value={income.matchCapPercent ?? 0}
                onValueChange={(matchCapPercent) => patch({ matchCapPercent })}
                error={errors[`${key}.matchCapPercent`]}
              />
            </div>
          </details>
        ) : null}
        {count > 1 && (
          <Button type="button" variant="ghost" size="sm" onClick={() => update((input) => removeIncome(input, income.id))} aria-label={`Remove ${name}`}>
            <Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
            Remove
          </Button>
        )}
      </div>
    </li>
  )
}

export function IncomeEditor(props: Props) {
  const { input, update } = props
  return (
    <div className="space-y-3">
      <ul className="space-y-3" aria-label="Incomes">
        {input.incomes.map((income, index) => (
          <IncomeRow key={income.id} {...props} income={income} index={index} count={input.incomes.length} />
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        {input.incomes.length < 12 && (
          <Button type="button" variant="secondary" size="sm" onClick={() => update(addIncome)}>
            <Plus className="w-4 h-4 mr-2" aria-hidden="true" />
            Add income
          </Button>
        )}
        <Button type="button" variant="ghost" size="sm" onClick={props.onImport}>
          <Download className="w-4 h-4 mr-2" aria-hidden="true" />
          Import from saved salary
        </Button>
      </div>
    </div>
  )
}
