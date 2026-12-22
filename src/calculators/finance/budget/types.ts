import type { SankeyData } from '@/calculators/types'
import type { FilingStatus, TaxCountry } from '@/tax/types'

export type BudgetPeriod =
  | 'hourly'
  | 'weekly'
  | 'biweekly'
  | 'semimonthly'
  | 'monthly'
  | 'bimonthly'
  | 'quarterly'
  | 'semiannual'
  | 'yearly'

export type BudgetKind = 'need' | 'want' | 'saving'
export type DisplayPeriod = 'monthly' | 'yearly' | 'weekly' | 'paycheck'
export type EarnerId = 'you' | 'partner'
export type SplitPreset = '50-30-20' | '60-20-20' | '70-20-10' | 'custom'
export type CategoryId =
  | 'housing'
  | 'utilities'
  | 'food'
  | 'transport'
  | 'insurance'
  | 'health'
  | 'debt'
  | 'family'
  | 'subscriptions'
  | 'lifestyle'
  | 'travel'
  | 'giving'
  | 'savings'
  | 'other'

export interface BudgetIncome {
  id: string
  label: string
  amount: number
  period: BudgetPeriod
  /** Take-home amounts are used as entered. Gross amounts run through the tax engine. */
  basis: 'takehome' | 'gross'
  earner?: EarnerId
  /** Hourly pay only. */
  hoursPerWeek?: number
  /** Gross only: share of gross pay put into a pre-tax retirement plan. */
  retirementPercent?: number
  /** Gross only: health premiums, HSA or FSA per pay period (per month when paid hourly). */
  benefitDeductions?: number
  /** Gross only: share of the contribution the employer matches. */
  matchPercent?: number
  /** Gross only: contributions above this percent of gross are not matched. */
  matchCapPercent?: number
  /** Name of the saved calculation this income was imported from. */
  sourceName?: string
}

export interface BudgetLoan {
  /** Where the numbers come from: a current statement or the original loan terms. */
  basis: 'statement' | 'original'
  country: 'US' | 'CA'
  /** Annual note rate in percent. */
  rate: number
  /** Statement: balance owed at the start of this month. */
  balance?: number
  /** Statement: the entered payment includes property tax and insurance. */
  escrowIncluded?: boolean
  /** Statement: monthly property tax and insurance inside the entered payment. */
  escrow?: number
  /** Original loan: amount borrowed. */
  loanAmount?: number
  termYears?: number
  startYear?: number
  startMonth?: number
  homeValue?: number
  /** Yearly home price change in percent. */
  appreciation?: number
  /** Extra principal paid each month, on top of the payment. */
  extraMonthly?: number
  /** Name of the saved calculation these loan details were imported from. */
  sourceName?: string
}

export type InvestmentContributions = 'budget' | 'custom' | 'none'

/** Optional projection of money already invested. It does not change the monthly budget. */
export interface BudgetInvestment {
  enabled: boolean
  /** Amount invested today. */
  currentAmount: number
  /** Expected nominal yearly return in percent. */
  returnRate: number
  /** Show future values in today's money. */
  adjustForInflation: boolean
  inflationRate: number
  /** Projection length in years. */
  years: number
  /** Where monthly contributions come from. */
  contributions: InvestmentContributions
  /** Monthly contribution when the source is custom. */
  monthlyContribution?: number
  /** Lower and higher return rates for comparison. Default to the expected return minus and plus 2 points. */
  lowReturn?: number
  highReturn?: number
  /** Name of the saved calculation this investment was imported from. */
  sourceName?: string
}

export interface BudgetExpense {
  id: string
  category: CategoryId
  label: string
  amount: number
  period: BudgetPeriod
  kind: BudgetKind
  loan?: BudgetLoan
}

export interface BudgetTaxProfile {
  country: TaxCountry
  jurisdictionId: string
  filingStatus: FilingStatus
  taxYear: number
}

export interface BudgetOptions {
  display: DisplayPeriod
  split: SplitPreset
  targetNeeds: number
  targetWants: number
  targetSavings: number
  /** Cash set aside for emergencies today. */
  emergencyFund: number
  /** Fan every category out to its individual lines in the flow diagram. */
  showLines: boolean
}

export interface BudgetInput {
  incomes: BudgetIncome[]
  expenses: BudgetExpense[]
  tax?: BudgetTaxProfile
  options: BudgetOptions
  investment?: BudgetInvestment
  /** Month the plan is evaluated for. Stored so saved budgets reproduce exactly. */
  asOfYear: number
  asOfMonth: number
}

export interface IncomeLineResult {
  id: string
  label: string
  basis: 'takehome' | 'gross'
  annualGross: number | null
  incomeTax: number
  payrollTax: number
  retirement: number
  benefits: number
  match: number
  takeHome: number
  /** Tax and payroll as a share of gross. Null for take-home entries. */
  effectiveRate: number | null
}

export interface BudgetLineResult {
  id: string
  label: string
  category: CategoryId
  kind: BudgetKind
  entered: number
  period: BudgetPeriod
  annual: number
  monthly: number
  isLoan: boolean
}

export interface MortgageYear {
  year: number
  principal: number
  interest: number
  balance: number
  homeValue: number | null
  equity: number | null
}

export interface MortgageSnapshot {
  basis: 'statement' | 'original'
  /** Monthly payment entered, including taxes and insurance when present. */
  monthlyPayment: number
  principalAndInterest: number
  /** Property tax and insurance inside the payment. */
  escrow: number
  /** Principal-and-interest payment worked out from the original loan terms. Original basis only. */
  calculatedPayment: number | null
  paymentMismatch: boolean
  balance: number
  rate: number
  monthlyRate: number
  thisMonthPrincipal: number
  thisMonthInterest: number
  principalShareNow: number
  principalShareIn5Years: number | null
  remainingMonths: number
  payoffDate: string | null
  interestRemaining: number
  extraMonthly: number
  interestSaved: number
  monthsSaved: number
  homeValue: number | null
  equityNow: number | null
  equityIn5Years: number | null
  equityIn10Years: number | null
  balanceIn5Years: number
  balanceIn10Years: number
  years: MortgageYear[]
  warnings: string[]
}

export interface InvestmentYear {
  /** Whole years from now. */
  year: number
  calendarYear: number
  /** Value at the expected return, in future money. */
  balance: number
  /** Value at the expected return in today's money. Equals balance when inflation is not applied. */
  realBalance: number
  low: number
  high: number
  /** Contributions made so far, including the starting amount. */
  contributed: number
  /** Return earned during this year at the expected, lower and higher rates. */
  earned: number
  earnedLow: number
  earnedHigh: number
  mortgageBalance: number | null
  equity: number | null
}

export interface InvestmentProjection {
  years: number
  monthlyContribution: number
  contributionSource: InvestmentContributions
  returnRate: number
  lowReturn: number
  highReturn: number
  adjustedForInflation: boolean
  inflationRate: number
  /** Expected return after inflation, in percent. */
  realReturn: number
  startingAmount: number
  endingBalance: number
  endingRealBalance: number
  endingLow: number
  endingHigh: number
  totalContributions: number
  totalReturn: number
  /** Mortgage payoff, when loan details exist. */
  payoff: { month: number; yearsFromNow: number; calendarYear: number; date: string | null; investmentAtPayoff: number | null; withinHorizon: boolean } | null
  timeline: InvestmentYear[]
}

export type InsightTone = 'good' | 'info' | 'warn'

export interface BudgetInsight {
  id: string
  tone: InsightTone
  title: string
  detail: string
}

export interface SplitShare {
  /** Annual dollars. */
  amount: number
  /** Share of the split base, 0 to 100. */
  percent: number
  /** Target share, 0 to 100. */
  target: number
}

export interface BudgetResult {
  status: string
  warnings: string[]
  asOf: { year: number; month: number }
  display: { period: DisplayPeriod; perYear: number; label: string }
  income: {
    anyGross: boolean
    allGross: boolean
    gross: number | null
    takeHome: number
    federalTax: number
    regionalTax: number
    payrollTax: number
    payrollLabels: { label: string; amount: number }[]
    preTaxRetirement: number
    employerMatch: number
    benefits: number
    effectiveRate: number | null
    marginalRate: number | null
    lines: IncomeLineResult[]
  }
  lines: BudgetLineResult[]
  categories: { category: CategoryId; label: string; annual: number }[]
  /** Annual totals. */
  totals: {
    needs: number
    wants: number
    savingLines: number
    expenseLines: number
    extraPrincipal: number
  }
  leftover: number
  shortfall: boolean
  monthlyLeftover: number
  split: { base: number; needs: SplitShare; wants: SplitShare; savings: SplitShare; unassigned: SplitShare }
  savingsRate: number | null
  netWorthGrowth: { savings: number; retirement: number; match: number; principal: number; total: number }
  mortgage: MortgageSnapshot | null
  investment: InvestmentProjection | null
  emergency: { needsMonthly: number; targetLow: number; targetHigh: number; runwayMonths: number | null }
  nonMonthly: { count: number; annual: number; monthlySetAside: number }
  subscriptionsAnnual: number
  paychecks: { perYear: number; extraMonths: number } | null
  housing: { monthly: number; shareOfTakeHome: number | null; shareOfGross: number | null; backEndDti: number | null }
  insights: BudgetInsight[]
  takeHomeSlices: { label: string; amount: number }[]
  flows: SankeyData
  taxConfigVersion?: string
  coverage?: { included: string[]; excluded: string[]; sources: string[] }
}
