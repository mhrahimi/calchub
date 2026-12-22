import { getTaxConfig, TAX_CONFIG_VERSION } from '@/tax/registry'
import { computeCombinedTax } from '@/tax/engine/progressiveTax'
import type { CalculationExplanation, ChartData, TableData } from '@/calculators/types'
import type { IncomeTaxInput, IncomeTaxResult } from './types'

export function calculateIncomeTax(input: IncomeTaxInput): IncomeTaxResult {
  const { federal, regional } = getTaxConfig(
    input.country,
    input.jurisdictionId,
    input.taxYear,
  )
  const result = computeCombinedTax({
    grossIncome: input.grossIncome,
    pretaxDeductions: input.pretaxDeductions,
    useStandardDeduction: input.country === 'US' ? input.useStandardDeduction : false,
    filingStatus: input.filingStatus,
    federal,
    regional,
  })

  const excluded = ['Payroll contributions and local taxes', 'Itemized deductions, personal credits, benefits, capital gains and special income treatment', ...(input.country === 'CA' ? ['Employment, age, tuition and other non-refundable credits', ...(input.jurisdictionId === 'ontario' ? ['Ontario health premium and provincial surtax'] : [])] : ['Unconfigured state deductions and exemptions', 'Filing-status-specific state brackets where only a generic schedule is configured'])]
  const coverage = { status: 'approximate' as const, taxYear: input.taxYear, jurisdiction: `${input.country}/${regional.name}`, sourceDate: null,
    sources: [federal.metadata?.source, regional.metadata?.source].filter((s): s is string => !!s),
    included: ['Configured federal and regional brackets / flat rates', 'Configured surtaxes and standard deductions; entered pretax deductions', ...(input.country === 'CA' ? ['Basic personal amount credits' + (input.jurisdictionId === 'quebec' ? ' and the federal Quebec abatement' : '')] : [])], excluded }
  const notes: string[] = [
    'Rough headline estimate. Source dates are incomplete for the configured jurisdictions; some 2026 values remain provisional.',
    `Coverage: ${coverage.jurisdiction}; included: ${coverage.included.join('; ')}.`,
    `Excluded: ${excluded.join('; ')}.`,
    `Sources: ${coverage.sources.join('; ')}.`,
    `Tax year ${input.taxYear}. Estimated liability, not a filed return.`,
  ]
  if (federal.metadata?.notes) notes.push(...federal.metadata.notes)
  if (regional.metadata?.notes) notes.push(...regional.metadata.notes)

  return {
    ...result,
    taxConfigVersion: TAX_CONFIG_VERSION,
    coverage,
    notes,
  }
}

export function explainIncomeTax(input: IncomeTaxInput, result: IncomeTaxResult): CalculationExplanation {
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
  return {
    title: 'Rough headline income-tax estimate',
    steps: [
      {
        label: 'Taxable income',
        expression:
          input.country === 'US'
            ? `Taxable = max(0, ${money(input.grossIncome)} − ${money(input.pretaxDeductions)} − ${money(result.standardDeduction)})`
            : `Taxable = max(0, ${money(input.grossIncome)} − ${money(input.pretaxDeductions)})`,
        result: money(result.taxableIncome),
      },
      {
        label: 'Federal tax (marginal brackets)',
        result: `$${result.federalTax.toFixed(2)}`,
      },
      {
        label: 'Regional tax',
        result: `$${result.regionalTax.toFixed(2)}`,
      },
      {
        label: 'Effective / marginal rates',
        result: `${(result.effectiveRate * 100).toFixed(2)}% effective, ${(result.marginalRate * 100).toFixed(2)}% marginal`,
      },
    ],
    assumptions: result.notes,
  }
}

export function buildIncomeTaxCharts(result: IncomeTaxResult): ChartData[] {
  const slices = [
    { x: 'Federal tax', y: result.federalTax },
    { x: 'State / provincial tax', y: result.regionalTax },
    { x: 'After-tax income', y: result.afterTaxIncome },
  ].filter((s) => s.y > 0)
  const percent = (rate: number) => `${Number((rate * 100).toFixed(2))}%`
  const brackets = result.federalBreakdown.filter((b) => b.taxableInBracket > 0)
  return [
    {
      type: 'pie',
      title: 'Where your income goes',
      valueFormat: 'currency',
      series: [{ name: 'Composition', data: slices }],
    },
    ...(brackets.length > 1
      ? [
          {
            type: 'bar' as const,
            title: 'Federal taxable income by bracket',
            xLabel: 'Federal bracket rate',
            valueFormat: 'currency' as const,
            series: [
              {
                name: 'Taxable income in bracket',
                data: brackets.map((b) => ({ x: percent(b.rate), y: b.taxableInBracket })),
                color: '#4A7FD4',
              },
              {
                name: 'Tax in bracket',
                data: brackets.map((b) => ({ x: percent(b.rate), y: b.taxInBracket })),
                color: '#163B8C',
              },
            ],
          },
        ]
      : []),
  ]
}

export function buildIncomeTaxTable(result: IncomeTaxResult): TableData {
  const rows: Array<Record<string, string | number>> = result.federalBreakdown.map((b) => ({
    layer: 'Federal',
    lower: b.lower,
    upper: b.upper === Infinity ? '∞' : b.upper,
    rate: b.rate,
    taxable: b.taxableInBracket,
    tax: b.taxInBracket,
  }))
  const creditRow = (layer: string, label: string, amount: number) => ({ layer, lower: label, upper: '', rate: '', taxable: '', tax: -amount })
  if (result.federalCredit > 0) rows.push(creditRow('Federal', 'Basic personal amount credit', result.federalCredit))
  if (result.federalAbatement > 0) rows.push(creditRow('Federal', 'Quebec abatement (16.5%)', result.federalAbatement))
  for (const b of result.regionalBreakdown) {
    rows.push({
      layer: 'Regional',
      lower: b.lower,
      upper: b.upper === Infinity ? '∞' : b.upper,
      rate: b.rate,
      taxable: b.taxableInBracket,
      tax: b.taxInBracket,
    })
  }
  if (result.regionalCredit > 0) rows.push(creditRow('Regional', 'Basic personal amount credit', result.regionalCredit))
  return {
    title: 'Marginal bracket table',
    columns: [
      { key: 'layer', label: 'Layer', align: 'left' },
      { key: 'lower', label: 'Lower', align: 'right', format: 'currency' },
      { key: 'upper', label: 'Upper', align: 'right' },
      { key: 'rate', label: 'Rate', align: 'right', format: 'percent' },
      { key: 'taxable', label: 'Taxed in bracket', align: 'right', format: 'currency' },
      { key: 'tax', label: 'Tax', align: 'right', format: 'currency' },
    ],
    rows,
  }
}
