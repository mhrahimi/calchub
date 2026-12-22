import { currencySymbol } from '@/utils/currency'
import { useState } from 'react'
import { Banknote, CalendarDays } from 'lucide-react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { BracketLadder } from '@/components/calculator/BracketLadder'
import { ChartPanel } from '@/components/calculator/ChartPanel'
import { DataTable } from '@/components/calculator/DataTable'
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
      pretaxRetirement: 0,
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
    ownsCharts: true,
    csvFilename: 'salary-breakdown.csv',
    getShareText: (r, _input, formatResultCurrency) =>
      `Estimated take-home: ${formatResultCurrency(r.estimatedNetAnnual)}/year`,
    renderResults: (r, input, formatResultCurrency) => {
      const perLabel = frequencyPerLabel(input.toFrequency)
      const takeHomePct = `${Math.round(r.takeHomeRate * 100)}% take-home`
      const deductedPct = `${Math.round((1 - r.takeHomeRate) * 100)}% taxes & payroll`
      const resultCharts = buildSalaryCharts(r)
      const frequencyTable = buildSalaryTable(r)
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
            <MetricRow label="Federal tax" value={formatResultCurrency(r.federalTax)} />
            <MetricRow label="State / provincial" value={formatResultCurrency(r.regionalTax)} />
            <MetricRow label="Payroll" value={formatResultCurrency(r.payrollTotal)} />
            {r.payrollLabels.map((item) => (
              <MetricRow key={item.label} label={item.label} value={formatResultCurrency(item.amount)} />
            ))}
            {r.pretaxDeductions > 0 && (
              <MetricRow label="Other pre-tax deductions" value={formatResultCurrency(r.pretaxDeductions)} />
            )}
            {(r.pretaxRetirement ?? 0) > 0 && (
              <MetricRow label="Pre-tax retirement" value={formatResultCurrency(r.pretaxRetirement)} />
            )}
          </Panel>
          <p className="text-xs text-text-muted pt-2 pb-2">
            Tax year {input.taxYear ?? 2026} estimate — not a tax return.
          </p>
          {resultCharts.map((chart, index) => (
            <ChartPanel key={index} data={chart} />
          ))}
          {frequencyTable.rows.length > 0 ? <DataTable table={frequencyTable} /> : null}
          <BracketLadder result={r} />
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
              prefix={currencySymbol()}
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
              label="Pre-tax retirement (annual)"
              hint="401(k), 403(b) or RRSP contributions from pay. They lower income tax but not Social Security, Medicare, CPP or EI."
              prefix={currencySymbol()}
              grouped
              value={form.pretaxRetirement ?? 0}
              onValueChange={(n) => set('pretaxRetirement', n)}
              error={errors.pretaxRetirement}
            />
            <Input
              label="Other pre-tax deductions (annual)"
              hint="Health premiums, HSA or FSA. These lower income tax and, in the US, payroll tax."
              prefix={currencySymbol()}
              grouped
              value={form.pretaxDeductions ?? 0}
              onValueChange={(n) => set('pretaxDeductions', n)}
              error={errors.pretaxDeductions}
            />
          </CalcSection>
          <Note>Your estimate updates automatically as you edit.</Note>
        </div>
      }
    />
  )
}
