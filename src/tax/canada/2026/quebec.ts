import type { TaxJurisdictionConfig } from '../../types'

export const quebec2026: TaxJurisdictionConfig = {
  id: 'quebec',
  country: 'CA',
  year: 2026,
  name: 'Quebec',
  basicPersonalCredit: { amount: 18951, creditRate: 0.14 },
  federalAbatementRate: 0.165,
  brackets: [
    { lower: 0, upper: 54345, rate: 0.14 },
    { lower: 54345, upper: 108680, rate: 0.19 },
    { lower: 108680, upper: 132245, rate: 0.24 },
    { lower: 132245, upper: Infinity, rate: 0.2575 },
  ],
  metadata: {
    source: 'Revenu Québec 2026 rates',
    notes: [
      'Quebec employee payroll uses QPP rather than CPP, plus QPIP and EI at the Quebec rate.',
      'Basic personal amount (provisional 2026 amount) and the 16.5% federal abatement are applied. Other Quebec credits are not modeled.',
    ],
  },
}
