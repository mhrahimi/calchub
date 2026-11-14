import { useState } from 'react'
import { Banknote, CalendarDays } from 'lucide-react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { BracketLadder } from '@/components/calculator/BracketLadder'
import { CalcSection, HeroResult, KeyMetrics, Note, Panel } from '@/components/calculator/sections'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { JurisdictionSelect } from '@/components/ui/JurisdictionSelect'
import { MetricRow } from '@/components/ui/ResultBlock'
import { useCalculatorPage } from './useCalculatorPage'
import { useApp } from '@/app/providers'
import {
  calculateSalary,
  explainSalary,
  buildSalaryCharts,
  buildSalaryTable,
} from '@/calculators/finance/salary/calculate'
import { validateSalary } from '@/calculators/finance/salary/validation'
import { FREQ_OPTIONS, frequencyPerLabel } from '@/calculators/finance/salary/frequencies'
import type { PayFrequency, SalaryInput } from '@/calculators/finance/salary/types'
import type { FilingStatus, TaxCountry } from '@/tax/types'
import { defaultJurisdictionId } from '@/tax/guessJurisdiction'

export default function SalaryPage() {
  const { settings } = useApp()
  const [defaultInput] = useState<SalaryInput>(() => {
    const country = settings.country
    return {
      amount: 100000,
      fromFrequency: 'annual',
      toFrequency: 'monthly',
      hoursPerWeek: 40,
      weeksPerYear: 52,
      country,
      jurisdictionId: defaultJurisdictionId(country),
      filingStatus: 'single',
      pretaxDeductions: 0,
      taxYear: settings.defaultTaxYear,
    }
  })

  const { form, set, errors, handleCalculate, layoutProps } = useCalculatorPage({
    calculatorId: 'salary',
    defaultInput,
    validate: validateSalary,
    calculate: calculateSalary,
    explain: explainSalary,
    buildCharts: buildSalaryCharts,
    buildTable: buildSalaryTable,
    live: true,
    csvFilename: 'salary-breakdown.csv',
    getShareText: (r, _input, formatResultCurrency) =>
      `Estimated take-home: ${formatResultCurrency(r.estimatedNetAnnual)}/year`,
    renderResults: (r, input, formatResultCurrency) => {
      const perLabel = frequencyPerLabel(input.toFrequency)
      const takeHomePct = `${Math.round(r.takeHomeRate * 100)}% take-home`
      const deductedPct = `${Math.round((1 - r.takeHomeRate) * 100)}% taxes & payroll`
      return (
        <div className="calc-results">
          <HeroResult
            eyebrow="ESTIMATED TAKE-HOME"
            eyebrowRight="annual"
            title="Estimated take-home (annual)"
            amount={formatResultCurrency(r.estimatedNetAnnual)}
          />
          <KeyMetrics
            items={[
              {
                icon: <Banknote aria-hidden="true" />,
                label: 'Annual gross',
                value: formatResultCurrency(r.annualGross),
                note: takeHomePct,
              },
              {
                icon: <CalendarDays aria-hidden="true" />,
                label: perLabel,
                value: formatResultCurrency(r.convertedAmount),
                note: deductedPct,
              },
            ]}
          />
          <Panel title="Taxes and payroll">
            <MetricRow label="Gross" value={formatResultCurrency(r.annualGross)} />
            <MetricRow label="Federal tax" value={formatResultCurrency(r.federalTax)} />
            <MetricRow label="State / provincial" value={formatResultCurrency(r.regionalTax)} />
            <MetricRow label="Payroll" value={formatResultCurrency(r.payrollTotal)} />
            {r.payrollLabels.map((item) => (
              <MetricRow key={item.label} label={item.label} value={formatResultCurrency(item.amount)} />
            ))}
            {r.pretaxDeductions > 0 && (
              <MetricRow label="Pretax deductions" value={formatResultCurrency(r.pretaxDeductions)} />
            )}
            <MetricRow label={perLabel} value={formatResultCurrency(r.convertedAmount)} />
          </Panel>
          <BracketLadder
            federal={{
              taxableIncome: r.taxableIncome,
              tax: r.federalTax,
              slices: r.federalBreakdown,
            }}
            regional={{
              taxableIncome: r.regionalTaxableIncome,
              tax: r.regionalTax,
              slices: r.regionalBreakdown,
              kind: r.regionalTaxKind,
              emptyLabel:
                input.country === 'CA'
                  ? 'No provincial income tax modeled for this selection.'
                  : 'No state income tax in this jurisdiction.',
            }}
          />
          <p className="text-xs text-text-muted pt-2">
            Tax year {input.taxYear ?? 2026} estimate — not a tax return.
          </p>
        </div>
      )
    },
  })

  const showHourly = form.fromFrequency === 'hourly' || form.toFrequency === 'hourly'

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          <CalcSection index={1} title="Pay">
            <Input
              label="Amount"
              prefix="$"
              grouped
              value={form.amount}
              onValueChange={(n) => set('amount', n)}
              error={errors.amount}
            />
            <Select
              label="From frequency"
              value={form.fromFrequency}
              onChange={(v) => set('fromFrequency', v as PayFrequency)}
              options={FREQ_OPTIONS}
            />
            <Select
              label="To frequency"
              value={form.toFrequency}
              onChange={(v) => set('toFrequency', v as PayFrequency)}
              options={FREQ_OPTIONS}
            />
            {showHourly && (
              <>
                <Input
                  label="Hours per week"
                  type="number"
                  value={form.hoursPerWeek ?? 40}
                  onChange={(e) => set('hoursPerWeek', +e.target.value)}
                  error={errors.hoursPerWeek}
                />
                <Input
                  label="Weeks per year"
                  type="number"
                  value={form.weeksPerYear ?? 52}
                  onChange={(e) => set('weeksPerYear', +e.target.value)}
                  error={errors.weeksPerYear}
                />
              </>
            )}
          </CalcSection>
          <CalcSection index={2} title="Tax settings">
            <Select
              label="Country"
              value={form.country ?? 'US'}
              onChange={(v) => {
                const country = v as TaxCountry
                set('country', country)
                set('jurisdictionId', defaultJurisdictionId(country))
              }}
              options={[
                { value: 'US', label: 'United States' },
                { value: 'CA', label: 'Canada' },
              ]}
            />
            <JurisdictionSelect
              country={form.country ?? 'US'}
              value={form.jurisdictionId ?? ''}
              onChange={(id) => set('jurisdictionId', id)}
              error={errors.jurisdictionId}
            />
            {form.country === 'US' && (
              <Select
                label="Filing status"
                value={form.filingStatus ?? 'single'}
                onChange={(v) => set('filingStatus', v as FilingStatus)}
                options={[
                  { value: 'single', label: 'Single' },
                  { value: 'married_joint', label: 'Married filing jointly' },
                  { value: 'married_separate', label: 'Married filing separately' },
                  { value: 'head_of_household', label: 'Head of household' },
                ]}
              />
            )}
            <Input
              label="Deductions exempt from income and payroll tax (annual)"
              hint="Only deductions eligible for both. Other deduction types are not modeled."
              prefix="$"
              grouped
              value={form.pretaxDeductions ?? 0}
              onValueChange={(n) => set('pretaxDeductions', n)}
            />
          </CalcSection>
          <Note>Your estimate updates automatically as you edit.</Note>
        </div>
      }
    />
  )
}
