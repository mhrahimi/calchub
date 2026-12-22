import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { CalcSection, Note, Toggle } from '@/components/calculator/sections'
import { CurrencyDisplayContext } from '@/components/calculator/SnapshotFormat'
import { Button } from '@/components/ui/Button'
import { Input } from '@/components/ui/Input'
import { JurisdictionSelect } from '@/components/ui/JurisdictionSelect'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { Select } from '@/components/ui/Select'
import { useApp } from '@/app/providers'
import { inputsDiffer } from '@/exports/provenance'
import { buildBudgetCharts, buildBudgetTable, calculateBudget, explainBudget } from '@/calculators/finance/budget/calculate'
import { blankBudget, exampleBudget } from '@/calculators/finance/budget/defaults'
import { validateBudget } from '@/calculators/finance/budget/validation'
import { monthlyAmount } from '@/calculators/finance/budget/periods'
import type { SavedCalculation } from '@/calculators/types'
import type { BudgetInput, BudgetOptions, BudgetResult, BudgetTaxProfile, DisplayPeriod, SplitPreset } from '@/calculators/finance/budget/types'
import { SPLIT_PRESETS } from '@/calculators/finance/budget/categories'
import { clearBudgetDraft, loadBudgetDraft, saveBudgetDraft } from '@/persistence/budgetDraft'
import { defaultJurisdictionId } from '@/tax/guessJurisdiction'
import type { FilingStatus, TaxCountry } from '@/tax/types'
import { useCalculatorPage } from './useCalculatorPage'
import { BudgetResults, type BudgetActions } from './budget/BudgetResults'
import { ExpenseEditor } from './budget/ExpenseEditor'
import { IncomeEditor } from './budget/IncomeEditor'
import { ImportDialog } from './budget/ImportDialog'
import { InvestmentEditor } from './budget/InvestmentEditor'
import { addImportedIncome, applyMortgageImport, investmentFromSaved, mortgageFromSaved, salaryToIncome, type ImportKind } from './budget/importSaved'
import { addLoanDetails, defaultTaxProfile, setIncomeBasis, setSplit, setTarget } from './budget/edit'

type Update = (change: (input: BudgetInput) => BudgetInput) => void

const DISPLAY_OPTIONS: { value: DisplayPeriod; label: string }[] = [
  { value: 'monthly', label: 'Per month' },
  { value: 'yearly', label: 'Per year' },
  { value: 'weekly', label: 'Per week' },
  { value: 'paycheck', label: 'Per paycheck (first income)' },
]

const SPLIT_OPTIONS: { value: SplitPreset; label: string }[] = [
  ...(Object.keys(SPLIT_PRESETS) as Array<keyof typeof SPLIT_PRESETS>).map((value) => ({ value, label: SPLIT_PRESETS[value].label })),
  { value: 'custom', label: 'Custom' },
]

function focusField(id: string) {
  window.setTimeout(() => {
    const element = document.getElementById(id)
    const details = element?.closest('details')
    if (details) details.open = true
    element?.focus()
    element?.scrollIntoView?.({ block: 'center' })
  }, 0)
}

export default function BudgetPage() {
  const { settings } = useApp()
  const [initial] = useState(() => {
    const draft = loadBudgetDraft()
    return { input: draft ?? exampleBudget(), example: draft == null }
  })
  const [showExample, setShowExample] = useState(initial.example)
  const updateRef = useRef<Update>(() => {})

  const taxCountry: TaxCountry = settings.country
  const taxYear = settings.defaultTaxYear

  const [importRequest, setImportRequest] = useState<{ kind: ImportKind; expenseId?: string } | null>(null)
  const [importNote, setImportNote] = useState<string | null>(null)

  const actions = useMemo<BudgetActions>(
    () => ({
      makeGross: (id) => {
        updateRef.current((input) => setIncomeBasis(input, id, 'gross', taxCountry, taxYear))
        focusField(`income-${id}-amount`)
      },
      addLoan: (id) => {
        updateRef.current((input) => addLoanDetails(input, id, taxCountry))
        focusField(`loan-${id}-balance`)
      },
      focus: focusField,
      importMortgage: (id) => setImportRequest({ kind: 'mortgage', expenseId: id }),
    }),
    [taxCountry, taxYear],
  )

  const { form, setForm, errors, handleCalculate, layoutProps, result } = useCalculatorPage<BudgetInput, BudgetResult>({
    calculatorId: 'budget',
    defaultInput: initial.input,
    validate: validateBudget,
    calculate: calculateBudget,
    explain: explainBudget,
    buildCharts: buildBudgetCharts,
    buildTable: buildBudgetTable,
    live: true,
    ownsCharts: true,
    csvFilename: 'budget.csv',
    getShareText: (result, _input, money) =>
      `${result.shortfall ? 'Short' : 'Left over'}: ${money(Math.abs(result.leftover / result.display.perYear))} ${result.display.label}`,
    renderResults: (result, input) => (
      <CurrencyDisplayContext.Provider value="symbol">
        <BudgetResults result={result} input={input} actions={actions} />
      </CurrencyDisplayContext.Provider>
    ),
  })

  const update = useCallback<Update>((change) => setForm((current) => change(current)), [setForm])
  updateRef.current = update

  const edited = useMemo(() => inputsDiffer(form, initial.input), [form, initial.input])
  useEffect(() => {
    if (edited && showExample) setShowExample(false)
  }, [edited, showExample])
  useEffect(() => {
    if (!edited) return
    const timer = window.setTimeout(() => saveBudgetDraft(form), 400)
    return () => window.clearTimeout(timer)
  }, [form, edited])

  const setOptions = (change: (options: BudgetOptions) => BudgetOptions) => update((input) => ({ ...input, options: change(input.options) }))
  const setTax = (change: Partial<BudgetTaxProfile>) =>
    update((input) => ({ ...input, tax: { ...(input.tax ?? defaultTaxProfile(taxCountry, taxYear)), ...change } }))

  const anyGross = form.incomes.some((income) => income.basis === 'gross')
  const tax = form.tax ?? defaultTaxProfile(taxCountry, taxYear)
  const errorCount = Object.keys(errors).filter((key) => key !== 'calculation').length
  const { options } = form

  const applyImport = (record: SavedCalculation, kind: ImportKind) => {
    setImportNote(null)
    if (kind === 'income') {
      update((input) => addImportedIncome(input, salaryToIncome(record)))
    } else if (kind === 'mortgage') {
      const imported = mortgageFromSaved(record, new Date(form.asOfYear, form.asOfMonth - 1, 1))
      update((input) => applyMortgageImport(input, imported, importRequest?.expenseId))
      if (imported.note) setImportNote(imported.note)
    } else {
      update((input) => ({ ...input, investment: investmentFromSaved(record, input.investment) }))
    }
    setImportRequest(null)
  }

  const budgetMonthly = useMemo(() => {
    const saving = form.expenses.filter((expense) => expense.kind === 'saving').reduce((sum, expense) => sum + monthlyAmount(expense.amount, expense.period), 0)
    const fromPay = result ? (result.income.preTaxRetirement + result.income.employerMatch) / 12 : 0
    return Math.round((saving + fromPay) * 100) / 100
  }, [form.expenses, result])

  const startBlank = () => {
    clearBudgetDraft()
    setShowExample(false)
    setForm(blankBudget())
  }

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          {showExample && (
            <div className="rounded-xl border border-border bg-surface-lighter p-3 space-y-2" role="note">
              <p className="text-sm text-text-secondary">
                This is an example budget so you can see how it works. Replace the numbers with yours, or start empty.
              </p>
              <Button type="button" variant="secondary" size="sm" onClick={startBlank}>Start with a blank budget</Button>
            </div>
          )}
          <CalcSection index={1} title="Income">
            <p className="text-sm text-text-muted">Enter what lands in your account. If you only know your pay before tax, choose “Before tax” and we estimate the rest.</p>
            <IncomeEditor input={form} errors={errors} update={update} country={taxCountry} taxYear={taxYear} onImport={() => setImportRequest({ kind: 'income' })} />
          </CalcSection>
          {anyGross && (
            <CalcSection index={2} title="Tax settings">
              <Select
                id="budget-tax-country"
                label="Country"
                value={tax.country}
                onChange={(value) => {
                  const country = value as TaxCountry
                  setTax({ country, jurisdictionId: defaultJurisdictionId(country), filingStatus: 'single' })
                }}
                options={[
                  { value: 'US', label: 'United States' },
                  { value: 'CA', label: 'Canada' },
                ]}
              />
              <JurisdictionSelect country={tax.country} value={tax.jurisdictionId} onChange={(id) => setTax({ jurisdictionId: id })} error={errors['tax.jurisdictionId']} />
              {tax.country === 'US' && (
                <Select
                  id="budget-tax-filing"
                  label="Filing status"
                  value={tax.filingStatus}
                  onChange={(value) => setTax({ filingStatus: value as FilingStatus })}
                  options={[
                    { value: 'single', label: 'Single' },
                    { value: 'married_joint', label: 'Married filing jointly' },
                    { value: 'married_separate', label: 'Married filing separately' },
                    { value: 'head_of_household', label: 'Head of household' },
                  ]}
                />
              )}
              {errors['tax.taxYear'] && <p role="alert" className="text-sm text-red-600">{errors['tax.taxYear']}</p>}
              <Note>Married filing jointly puts both partners’ pay on one return. Otherwise each person’s pay is taxed separately.</Note>
            </CalcSection>
          )}
          <CalcSection index={anyGross ? 3 : 2} title="Spending and saving">
            <p className="text-sm text-text-muted">Enter each amount with how often you pay it. Yearly and quarterly bills are spread across the year for you.</p>
            <ExpenseEditor input={form} errors={errors} update={update} loanCountry={form.tax?.country ?? taxCountry} onImportMortgage={(expenseId) => setImportRequest({ kind: 'mortgage', expenseId })} />
          </CalcSection>
          <CalcSection index={anyGross ? 4 : 3} title="Investments (optional)">
            <InvestmentEditor input={form} errors={errors} update={update} budgetMonthly={budgetMonthly} onImport={() => setImportRequest({ kind: 'investment' })} />
          </CalcSection>
          <CalcSection index={anyGross ? 5 : 4} title="Plan options">
            <Select
              id="budget-display"
              label="Show results"
              value={options.display}
              onChange={(value) => setOptions((current) => ({ ...current, display: value as DisplayPeriod }))}
              options={DISPLAY_OPTIONS}
            />
            <div className="space-y-1.5">
              <span className="block text-sm font-medium text-text-primary">Needs, wants and saving target</span>
              <SegmentedControl label="Spending split target" value={options.split} onChange={(split) => setOptions((current) => setSplit(current, split))} options={SPLIT_OPTIONS} />
            </div>
            {options.split === 'custom' && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <Input id="budget-target-needs" label="Needs" type="number" suffix="%" value={options.targetNeeds} onValueChange={(value) => setOptions((current) => setTarget(current, 'targetNeeds', value))} />
                <Input id="budget-target-wants" label="Wants" type="number" suffix="%" value={options.targetWants} onValueChange={(value) => setOptions((current) => setTarget(current, 'targetWants', value))} />
                <Input id="budget-target-savings" label="Saving" type="number" suffix="%" value={options.targetSavings} onValueChange={(value) => setOptions((current) => setTarget(current, 'targetSavings', value))} />
              </div>
            )}
            <Input
              id="budget-emergency"
              label="Emergency fund today"
              prefix="$"
              grouped
              hint="Optional. Shows how many months of needs it covers."
              value={options.emergencyFund}
              onValueChange={(emergencyFund) => setOptions((current) => ({ ...current, emergencyFund }))}
              error={errors['options.emergencyFund']}
            />
            <Toggle
              checked={options.showLines}
              onChange={(showLines) => setOptions((current) => ({ ...current, showLines }))}
              label="Show every line in the flow diagram"
              description="Splits each category into the lines you entered."
            />
          </CalcSection>
          {importNote && <p role="status" className="text-sm text-text-secondary">{importNote}</p>}
          {errorCount > 0 && (
            <p role="status" className="text-sm text-red-600">
              Fix the highlighted fields to see your budget.
            </p>
          )}
          <Note>Your budget updates as you edit and is kept on this device only.</Note>
          <ImportDialog kind={importRequest?.kind ?? null} onClose={() => setImportRequest(null)} onPick={applyImport} />
        </div>
      }
    />
  )
}
