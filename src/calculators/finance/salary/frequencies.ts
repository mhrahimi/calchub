import type { PayFrequency } from './types'

export const FREQ_OPTIONS: { value: PayFrequency; label: string }[] = [
  { value: 'annual', label: 'Annual' },
  { value: 'monthly', label: 'Monthly' },
  { value: 'semi-monthly', label: 'Semi-monthly' },
  { value: 'biweekly', label: 'Biweekly' },
  { value: 'weekly', label: 'Weekly' },
  { value: 'daily', label: 'Daily' },
  { value: 'hourly', label: 'Hourly' },
]

export const FREQ_LABELS: Record<PayFrequency, string> = Object.fromEntries(
  FREQ_OPTIONS.map((o) => [o.value, o.label]),
) as Record<PayFrequency, string>

export function frequencyPerLabel(freq: PayFrequency): string {
  switch (freq) {
    case 'annual':
      return 'Per year'
    case 'monthly':
      return 'Per month'
    case 'semi-monthly':
      return 'Per semi-monthly paycheck'
    case 'biweekly':
      return 'Per biweekly paycheck'
    case 'weekly':
      return 'Per week'
    case 'daily':
      return 'Per day'
    case 'hourly':
      return 'Per hour'
  }
}
