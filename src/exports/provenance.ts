import { displayNumber } from '@/utils/numberFormat'
import { CPI_VERSION } from '@/data/cpi/us-cpi-u'
import type { AppSettings, CalculationExplanation } from '@/calculators/types'
import type { ResultMetadata } from './resultMetadata'
import { stringifyCalculationData } from '@/utils/calculationJson'

export interface CalculationProvenance {
  currency: string | null
  locale: string | null
  measurementSystem: string | null
  calculatedAt: string
  modelVersion: string
  taxConfigVersion?: string
  dataRevision?: string
  units: Record<string, string>
  precision: string
  assumptions: string[]
}

/** A budget that estimates tax or reads a loan is denominated in that country's money; otherwise it follows the display setting. */
function budgetCurrency(input: Record<string, unknown>, fallback: string): string {
  const incomes = Array.isArray(input.incomes) ? (input.incomes as Array<{ basis?: string; amount?: number }>) : []
  const tax = input.tax as { country?: string } | undefined
  if (tax?.country && incomes.some((income) => income.basis === 'gross' && (income.amount ?? 0) > 0)) return tax.country === 'CA' ? 'CAD' : 'USD'
  const expenses = Array.isArray(input.expenses) ? (input.expenses as Array<{ loan?: { country?: string } }>) : []
  const loan = expenses.find((expense) => expense.loan)?.loan
  if (loan?.country) return loan.country === 'CA' ? 'CAD' : 'USD'
  return fallback
}

export function captureProvenance(id: string, inputs: object, metadata: ResultMetadata, settings: AppSettings, results: unknown, calculatedAt = new Date().toISOString()): CalculationProvenance {
  const input = inputs as Record<string, unknown>
  const r = results as Record<string, unknown>
  const units = Object.fromEntries(Object.entries(input).filter(([key,value]) => /(?:Unit|Frequency|Timing|System|Convention)$/.test(key) && typeof value === 'string').map(([key,value])=>[key,String(value)]))
  // Jurisdiction-specific calculations are denominated in that jurisdiction's money.
  const currency = ['income-tax','salary'].includes(id) && input.country ? (input.country === 'CA' ? 'CAD' : 'USD') : id === 'budget' ? budgetCurrency(input, settings.currency) : id === 'inflation' && input.mode === 'historical' ? 'USD' : settings.currency
  return { currency, locale: settings.numberFormat, measurementSystem: settings.measurementSystem, calculatedAt, modelVersion: metadata.modelVersion,
    taxConfigVersion: typeof r.taxConfigVersion === 'string' ? r.taxConfigVersion : undefined,
    dataRevision: id === 'inflation' && input.mode === 'historical' ? CPI_VERSION : undefined,
    units, precision: ['investment', 'compound-interest'].includes(id) ? 'Currency displayed to 2 decimals; growth and cash flows retain model precision until display.' : 'Currency displayed to 2 decimals; calculations retain model precision. Payment ledgers round to cents at events.', assumptions: [...metadata.assumptions] }
}

export function legacyProvenance(modelVersion: string, calculatedAt = ''): CalculationProvenance {
  return { currency:null, locale:null, measurementSystem:null, calculatedAt, modelVersion, units:{}, precision:'Not recorded', assumptions:[] }
}

export type CurrencyDisplay = 'code' | 'symbol'

export function snapshotCurrency(value: number, p?: CalculationProvenance, display: CurrencyDisplay = 'code'): string {
  const locale = p?.locale ?? 'en-US'
  if (!Number.isFinite(value)) return 'Not defined'
  if (display === 'symbol' && p?.currency) return new Intl.NumberFormat(locale, { style: 'currency', currency: p.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(value)
  const number = displayNumber(value, locale, 2, true)
  return `${p?.currency ?? 'Currency not recorded'} ${number}`
}

export function snapshotExplanation(explanation: CalculationExplanation, p: CalculationProvenance): CalculationExplanation {
  const text = (v: string) => v.replace(/\$/g, `${p.currency ?? '[currency not recorded]'} `)
  return { ...explanation, steps: explanation.steps.map(s=>({...s, expression:s.expression && text(s.expression), result:s.result && text(s.result)})), assumptions:explanation.assumptions?.map(text) }
}

export function inputsDiffer(a: unknown, b: unknown): boolean {
  const canonical = (v: unknown): unknown => Array.isArray(v) ? v.map(canonical) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).sort(([a],[b])=>a.localeCompare(b)).map(([k,x])=>[k,canonical(x)])) : v
  return stringifyCalculationData(canonical(a)) !== stringifyCalculationData(canonical(b))
}

/** Compact on-screen text; exported snapshots retain their explicit currency codes. */
export function snapshotText(text: string, p?: CalculationProvenance, display: CurrencyDisplay = 'code'): string {
  if (display === 'code' || !p?.currency) return text
  const symbol = new Intl.NumberFormat(p.locale ?? 'en-US', { style: 'currency', currency: p.currency, currencyDisplay: 'narrowSymbol' }).formatToParts(0).find(part => part.type === 'currency')?.value ?? p.currency
  return text.replaceAll(`${p.currency} `, symbol).replaceAll(` (${p.currency})`, '')
}
