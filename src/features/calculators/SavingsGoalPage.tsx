import { currencySymbol } from '@/utils/currency'
import { CalendarDays, Wallet } from 'lucide-react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { CalcSection, HeroResult, KeyMetrics, Note } from '@/components/calculator/sections'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useCalculatorPage } from './useCalculatorPage'
import { calculateSavingsGoal, explainSavingsGoal, buildSavingsGoalCharts, buildSavingsGoalTable } from '@/calculators/finance/savingsGoal/calculate'
import { validateSavingsGoal } from '@/calculators/finance/savingsGoal/validation'
import type { SavingsGoalInput } from '@/calculators/finance/savingsGoal/types'

const defaultInput: SavingsGoalInput = {
  solveFor: 'contribution',
  currentSavings: 5000,
  goalAmount: 50000,
  returnRate: 6,
  period: 10,
  periodUnit: 'years',
  contributionFrequency: 'monthly',
  periodicContribution: 300,
}

const PER_FREQUENCY: Record<string, string> = { monthly: '/month', 'bi-weekly': '/2 weeks', weekly: '/week', quarterly: '/quarter', annual: '/year' }

export default function SavingsGoalPage() {
  const { form, set, errors, handleCalculate, layoutProps } = useCalculatorPage({
    calculatorId: 'savings-goal',
    defaultInput,
    validate: validateSavingsGoal,
    calculate: calculateSavingsGoal,
    explain: explainSavingsGoal,
    buildCharts: buildSavingsGoalCharts,
    buildTable: buildSavingsGoalTable,
    live: true,
    csvFilename: 'savings-goal.csv',
    getShareText: (r, _input, formatResultCurrency) => `Savings goal: contribute ${formatResultCurrency(r.requiredContribution)} ${PER_FREQUENCY[_input.contributionFrequency] ?? 'per period'}`,
    renderResults: (r, input, formatResultCurrency) => {
      const per = PER_FREQUENCY[input.contributionFrequency] ?? '/period'
      const horizon = `${Number(r.timeToGoal.toFixed(2))} years`
      return (
      <div className="calc-results">
        <HeroResult
          eyebrow="YOUR GOAL"
          title={input.solveFor === 'contribution' ? 'Required contribution' : input.solveFor === 'time' ? 'Time to goal' : 'Projected balance'}
          amount={input.solveFor === 'contribution' ? formatResultCurrency(r.requiredContribution) : input.solveFor === 'time' ? horizon : formatResultCurrency(r.projectedBalance)}
          unit={input.solveFor === 'contribution' ? per : undefined}
        />
        <KeyMetrics items={[
          ...(input.solveFor !== 'contribution' ? [{ icon: <Wallet aria-hidden="true" />, label: `Contribution ${per}`, value: formatResultCurrency(r.requiredContribution) }] : []),
          ...(input.solveFor !== 'balance' ? [{ icon: <Wallet aria-hidden="true" />, label: 'Projected balance', value: formatResultCurrency(r.projectedBalance) }] : []),
          ...(input.solveFor !== 'time' ? [{ icon: <CalendarDays aria-hidden="true" />, label: 'Time horizon', value: horizon }] : []),
          { icon: <Wallet aria-hidden="true" />, label: 'Total contributions', value: formatResultCurrency(r.totalContributions) },
          ...(r.unmetWithdrawals > 0 ? [{ icon: <Wallet aria-hidden="true" />, label: 'Unmet withdrawals', value: formatResultCurrency(r.unmetWithdrawals) }] : []),
        ]} />
      </div>
      )
    },
  })

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          <CalcSection index={1} title="What to find">
            <Select
              label="Solve for"
              value={form.solveFor}
              onChange={(v) => set('solveFor', v as SavingsGoalInput['solveFor'])}
              options={[
                { value: 'contribution', label: 'Required contribution' },
                { value: 'time', label: 'Time to goal' },
                { value: 'balance', label: 'Projected balance' },
              ]}
            />
          </CalcSection>
          <CalcSection index={2} title="Known values">
            <Input label="Current savings" prefix={currencySymbol()} grouped value={form.currentSavings} onValueChange={(n) => set('currentSavings', n)} error={errors.currentSavings} />
            <Input label="Goal amount" prefix={currencySymbol()} grouped value={form.goalAmount} onValueChange={(n) => set('goalAmount', n)} error={errors.goalAmount} />
            {form.solveFor !== 'contribution' && (
              <Input
                label="Contribution per period"
                prefix={currencySymbol()}
                grouped
                signed
                value={form.periodicContribution ?? 0}
                onValueChange={(n) => set('periodicContribution', n)}
                error={errors.periodicContribution}
                hint="Negative amounts are withdrawals."
              />
            )}
            <Input label="Return rate" suffix="%" type="number" value={form.returnRate} onChange={(e) => set('returnRate', +e.target.value)} />
            {form.solveFor !== 'time' && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <Input label="Period" type="number" value={form.period} onChange={(e) => set('period', +e.target.value)} />
                <Select label="Period unit" value={form.periodUnit} onChange={(v) => set('periodUnit', v as 'years' | 'months')} options={[{ value: 'years', label: 'Years' }, { value: 'months', label: 'Months' }]} />
              </div>
            )}
            <Select
              label="Contribution frequency"
              value={form.contributionFrequency}
              onChange={(v) => set('contributionFrequency', v)}
              options={[
                { value: 'monthly', label: 'Monthly' },
                { value: 'bi-weekly', label: 'Bi-weekly' },
                { value: 'weekly', label: 'Weekly' },
                { value: 'quarterly', label: 'Quarterly' },
                { value: 'annual', label: 'Annual' },
              ]}
            />
            <Note>Your estimate updates automatically as you edit.</Note>
          </CalcSection>
        </div>
      }
    />
  )
}
