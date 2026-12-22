import type { TaxCountry, FilingStatus } from '@/tax/types'
import type { IncomeTaxResult } from '@/calculators/tax/incomeTax/types'
import type { CombinedBracketRow, TaxRatePoint } from './brackets'

/** @deprecated Conversion-only mode removed; take-home always includes frequency conversion. */
export type SalaryMode = 'conversion' | 'take-home'
export type PayFrequency =
  | 'annual'
  | 'monthly'
  | 'semi-monthly'
  | 'biweekly'
  | 'weekly'
  | 'daily'
  | 'hourly'

export type BracketSlice = IncomeTaxResult['federalBreakdown'][number]

export interface SalaryInput {
  /** Ignored; calculation always runs take-home. Kept for older saved/shared state. */
  mode?: SalaryMode
  amount: number
  fromFrequency: PayFrequency
  toFrequency: PayFrequency
  hoursPerWeek?: number
  weeksPerYear?: number
  country?: TaxCountry
  jurisdictionId?: string
  filingStatus?: FilingStatus
  /** Benefit deductions (health premiums, HSA, FSA) that reduce income tax and, in the US, payroll tax. */
  pretaxDeductions?: number
  /** Pre-tax retirement contributions (401(k), RRSP). Reduce income tax only; payroll taxes still apply. */
  pretaxRetirement?: number
  taxYear?: number
}

export interface SalaryResult {
  mode: 'take-home'
  annualGross: number
  convertedAmount: number
  toFrequency: PayFrequency
  equivalents: Record<PayFrequency, number>
  estimatedNetAnnual: number
  federalTax: number
  regionalTax: number
  payrollTotal: number
  payrollLabels: { label: string; amount: number }[]
  pretaxDeductions: number
  pretaxRetirement: number
  takeHomeRate: number
  taxableIncome: number
  regionalTaxableIncome: number
  federalBreakdown: BracketSlice[]
  regionalBreakdown: BracketSlice[]
  regionalTaxKind: 'progressive' | 'flat' | 'none'
  taxRateCurve: TaxRatePoint[]
  taxRateMarker: TaxRatePoint
  combinedBrackets: CombinedBracketRow[]
  waterfall: { label: string; amount: number }[]
  taxConfigVersion?: string
  coverage?: IncomeTaxResult['coverage']
  notes?: string[]
}
