import { TAX_CONFIG_VERSION, getRegionalConfig } from '@/tax/registry'
import { computePayroll, payrollWages, PAYROLL_SOURCES } from '@/tax/engine/payroll'
import { calculateIncomeTax } from '@/calculators/tax/incomeTax/calculate'
import type { CalculationExplanation, ChartData, TableData } from '@/calculators/types'
import type { PayFrequency, SalaryInput, SalaryResult } from './types'
import { FREQ_LABELS, FREQ_OPTIONS } from './frequencies'
import { buildTaxBracketAnalysis } from './brackets'

function periodsPerYear(freq: PayFrequency, hoursPerWeek = 40, weeksPerYear = 52): number {
  switch (freq) {
    case 'annual':
      return 1
    case 'monthly':
      return 12
    case 'semi-monthly':
      return 24
    case 'biweekly':
      return 26
    case 'weekly':
      return 52
    case 'daily':
      return weeksPerYear * 5
    case 'hourly':
      return hoursPerWeek * weeksPerYear
  }
}

function toAnnual(
  amount: number,
  freq: PayFrequency,
  hoursPerWeek = 40,
  weeksPerYear = 52,
): number {
  return amount * periodsPerYear(freq, hoursPerWeek, weeksPerYear)
}

function fromAnnual(
  annual: number,
  freq: PayFrequency,
  hoursPerWeek = 40,
  weeksPerYear = 52,
): number {
  return annual / periodsPerYear(freq, hoursPerWeek, weeksPerYear)
}

function round2(n: number): number {
  return Math.round(n * 100) / 100
}

const FREQUENCIES: PayFrequency[] = FREQ_OPTIONS.map((o) => o.value)

export function calculateSalary(input: SalaryInput): SalaryResult {
  const hours = input.hoursPerWeek ?? 40
  const weeks = input.weeksPerYear ?? 52
  const annualGross = round2(toAnnual(input.amount, input.fromFrequency, hours, weeks))

  const country = input.country!
  const jurisdictionId = input.jurisdictionId!
  const filingStatus = input.filingStatus ?? 'single'
  const pretax = Math.max(0, input.pretaxDeductions ?? 0)
  const retirement = Math.max(0, input.pretaxRetirement ?? 0)
  const pretaxIncomeTax = pretax + retirement
  const year = input.taxYear ?? 2026
  const regional = getRegionalConfig(country, jurisdictionId, year)
  const regionalTaxKind: SalaryResult['regionalTaxKind'] = regional.noIncomeTax
    ? 'none'
    : regional.flatRate !== undefined
      ? 'flat'
      : 'progressive'

  const tax = calculateIncomeTax({
    country,
    jurisdictionId,
    taxYear: year,
    grossIncome: annualGross,
    pretaxDeductions: pretaxIncomeTax,
    filingStatus,
    useStandardDeduction: country === 'US',
  })
  const payroll = computePayroll(country, payrollWages(country, annualGross, pretax), {
    filingStatus,
    jurisdictionId,
  })

  const estimatedNetAnnual = round2(annualGross - pretaxIncomeTax - tax.totalTax - payroll.total)
  const takeHomeRate = annualGross > 0 ? estimatedNetAnnual / annualGross : 0
  const bracketAnalysis = buildTaxBracketAnalysis({
    country,
    jurisdictionId,
    taxYear: year,
    filingStatus,
    annualGross,
    pretaxDeductions: pretaxIncomeTax,
    useStandardDeduction: country === 'US',
  })
  const waterfall = [
    { label: 'Gross', amount: annualGross },
    { label: 'Federal tax', amount: -tax.federalTax },
    { label: 'State / provincial tax', amount: -tax.regionalTax },
    { label: 'Payroll contributions', amount: -payroll.total },
    ...(pretax > 0 ? [{ label: 'Pretax deductions', amount: -pretax }] : []),
    ...(retirement > 0 ? [{ label: 'Pre-tax retirement', amount: -retirement }] : []),
    { label: 'Estimated net', amount: estimatedNetAnnual },
  ]

  return {
    mode: 'take-home',
    annualGross,
    convertedAmount: round2(fromAnnual(estimatedNetAnnual, input.toFrequency, hours, weeks)),
    toFrequency: input.toFrequency,
    equivalents: Object.fromEntries(
      FREQUENCIES.map((f) => [f, round2(fromAnnual(estimatedNetAnnual, f, hours, weeks))]),
    ) as Record<PayFrequency, number>,
    estimatedNetAnnual,
    federalTax: tax.federalTax,
    regionalTax: tax.regionalTax,
    payrollTotal: payroll.total,
    payrollLabels: payroll.labels,
    pretaxDeductions: pretax,
    pretaxRetirement: retirement,
    takeHomeRate,
    taxableIncome: tax.taxableIncome,
    regionalTaxableIncome: tax.regionalTaxableIncome,
    federalBreakdown: tax.federalBreakdown,
    regionalBreakdown: tax.regionalBreakdown,
    regionalTaxKind,
    taxRateCurve: bracketAnalysis.rateCurve,
    taxRateMarker: bracketAnalysis.marker,
    combinedBrackets: bracketAnalysis.combinedBrackets,
    waterfall,
    taxConfigVersion: TAX_CONFIG_VERSION,
    coverage: {
      ...tax.coverage,
      included: [...tax.coverage.included, 'Full-year employee payroll contributions'],
      excluded: tax.coverage.excluded
        .filter((item) => item !== 'Payroll contributions and local taxes')
        .concat(
          'Local taxes, payroll exemptions, partial-year employment and changes of employer/province',
        ),
      sources: [...tax.coverage.sources, ...(country === 'CA' ? PAYROLL_SOURCES : [])],
    },
    notes: tax.notes.filter((note) => !note.startsWith('Excluded:')),
  }
}

export function explainSalary(input: SalaryInput, result: SalaryResult): CalculationExplanation {
  return {
    title: 'Estimated take-home pay',
    steps: [
      { label: 'Annual gross', result: `$${result.annualGross.toFixed(2)}` },
      { label: 'Federal tax', result: `$${(result.federalTax ?? 0).toFixed(2)}` },
      { label: 'Regional tax', result: `$${(result.regionalTax ?? 0).toFixed(2)}` },
      { label: 'Payroll', result: `$${(result.payrollTotal ?? 0).toFixed(2)}` },
      {
        label: 'Estimated net (annual)',
        result: `$${(result.estimatedNetAnnual ?? 0).toFixed(2)}`,
      },
      {
        label: `Net ${FREQ_LABELS[input.toFrequency].toLowerCase()}`,
        result: `$${result.convertedAmount.toFixed(2)}`,
      },
    ],
    assumptions: [
      `Tax year ${input.taxYear ?? 2026} estimate using statutory brackets and employee payroll — not a tax return.`,
      ...(result.coverage
        ? [`Not modeled: ${result.coverage.excluded.slice(0, 3).join('; ')}.`]
        : []),
      ...(input.country === 'CA' && input.jurisdictionId === 'quebec'
        ? ['Quebec payroll includes QPP, QPIP and EI at the Quebec rate.']
        : []),
    ],
  }
}

export function buildSalaryCharts(result: SalaryResult): ChartData[] {
  if (!result.waterfall) return []
  const slices = [
    { x: 'Federal tax', y: result.federalTax ?? 0 },
    { x: 'State / provincial', y: result.regionalTax ?? 0 },
    { x: 'Payroll', y: result.payrollTotal ?? 0 },
    ...(result.pretaxDeductions && result.pretaxDeductions > 0
      ? [{ x: 'Pretax deductions', y: result.pretaxDeductions }]
      : []),
    ...(result.pretaxRetirement && result.pretaxRetirement > 0
      ? [{ x: 'Pre-tax retirement', y: result.pretaxRetirement }]
      : []),
    { x: 'Estimated net', y: result.estimatedNetAnnual ?? 0 },
  ].filter((s) => s.y > 0)

  return [
    {
      type: 'pie',
      title: 'Where gross pay goes (annual)',
      valueFormat: 'currency',
      series: [{ name: 'Composition', data: slices }],
    },
  ]
}

export function buildSalaryTable(result: SalaryResult): TableData {
  const selected = result.toFrequency
  const ordered = [
    selected,
    ...FREQUENCIES.filter((f) => f !== selected),
  ]
  const rows = ordered.map((freq) => ({
    frequency: freq === selected ? `${FREQ_LABELS[freq]} · selected` : FREQ_LABELS[freq],
    amount: result.equivalents[freq],
  }))
  return {
    title: 'Estimated net by pay frequency',
    columns: [
      { key: 'frequency', label: 'Pay frequency', align: 'left', format: 'text' },
      { key: 'amount', label: 'Estimated net', align: 'right', format: 'currency' },
    ],
    rows,
  }
}
