import type { BudgetIncome, BudgetPeriod, DisplayPeriod } from './types'

export const PERIOD_OPTIONS: { value: BudgetPeriod; label: string; perYear: number }[] = [
  { value: 'weekly', label: 'Every week', perYear: 52 },
  { value: 'biweekly', label: 'Every 2 weeks', perYear: 26 },
  { value: 'semimonthly', label: 'Twice a month', perYear: 24 },
  { value: 'monthly', label: 'Every month', perYear: 12 },
  { value: 'bimonthly', label: 'Every 2 months', perYear: 6 },
  { value: 'quarterly', label: 'Every 3 months', perYear: 4 },
  { value: 'semiannual', label: 'Twice a year', perYear: 2 },
  { value: 'yearly', label: 'Every year', perYear: 1 },
]

export const INCOME_PERIOD_OPTIONS: { value: BudgetPeriod; label: string }[] = [
  { value: 'hourly', label: 'Per hour' },
  ...PERIOD_OPTIONS.filter((option) => ['weekly', 'biweekly', 'semimonthly', 'monthly', 'yearly'].includes(option.value)),
]

const WEEKS_PER_YEAR = 52

/** Times per year a period occurs. Hourly pay uses hours per week over 52 weeks. */
export function perYear(period: BudgetPeriod, hoursPerWeek = 40): number {
  if (period === 'hourly') return Math.max(0, hoursPerWeek) * WEEKS_PER_YEAR
  return PERIOD_OPTIONS.find((option) => option.value === period)?.perYear ?? 12
}

export function annualAmount(amount: number, period: BudgetPeriod, hoursPerWeek = 40): number {
  return amount * perYear(period, hoursPerWeek)
}

export function monthlyAmount(amount: number, period: BudgetPeriod, hoursPerWeek = 40): number {
  return annualAmount(amount, period, hoursPerWeek) / 12
}

export function incomeAnnual(income: Pick<BudgetIncome, 'amount' | 'period' | 'hoursPerWeek'>): number {
  return annualAmount(income.amount, income.period, income.hoursPerWeek ?? 40)
}

/** Pay periods per year used for per-paycheck deductions. Hourly workers enter deductions per month. */
export function deductionPeriodsPerYear(income: Pick<BudgetIncome, 'period'>): number {
  return income.period === 'hourly' ? 12 : perYear(income.period)
}

export function periodLabel(period: BudgetPeriod): string {
  if (period === 'hourly') return 'per hour'
  return PERIOD_OPTIONS.find((option) => option.value === period)?.label.toLowerCase() ?? period
}

/** Bills that do not arrive every month and are worth setting money aside for. */
export function isNonMonthly(period: BudgetPeriod): boolean {
  return period === 'bimonthly' || period === 'quarterly' || period === 'semiannual' || period === 'yearly'
}

export function paycheckPeriod(period: BudgetPeriod): boolean {
  return period === 'weekly' || period === 'biweekly' || period === 'semimonthly'
}

export const DISPLAY_LABELS: Record<DisplayPeriod, string> = {
  monthly: 'per month',
  yearly: 'per year',
  weekly: 'per week',
  paycheck: 'per paycheck',
}

/** Resolve the display period against the first income. Falls back to monthly when it is not a paycheck. */
export function resolveDisplay(display: DisplayPeriod, incomes: BudgetIncome[]): { period: DisplayPeriod; perYear: number; label: string } {
  if (display === 'yearly') return { period: 'yearly', perYear: 1, label: DISPLAY_LABELS.yearly }
  if (display === 'weekly') return { period: 'weekly', perYear: 52, label: DISPLAY_LABELS.weekly }
  if (display === 'paycheck') {
    const first = incomes[0]
    if (first && paycheckPeriod(first.period)) {
      return { period: 'paycheck', perYear: perYear(first.period), label: DISPLAY_LABELS.paycheck }
    }
  }
  return { period: 'monthly', perYear: 12, label: DISPLAY_LABELS.monthly }
}
