import { describe, it, expect } from 'vitest'
import { calculateDti, buildDtiCharts } from './dti/calculate'
import { calculateDcf, buildDcfCharts } from './dcf/calculate'
import { calculateIncomeTax, buildIncomeTaxCharts } from '@/calculators/tax/incomeTax/calculate'

describe('chart audit', () => {
  it('DTI chart compares ratios with the lender guideline', () => {
    const r = calculateDti({ grossMonthlyIncome: 8000, housingCost: 2000, debtPayments: 500, guideline: 43 })
    const [chart] = buildDtiCharts(r)
    expect(chart.series[0].data.map((d) => d.y)).toEqual([25, 31.25, 43])
  })

  it('DCF chart set splits enterprise value into forecast and terminal parts', () => {
    const forecast = Array.from({ length: 3 }, (_, i) => ({ revenue: 100 + i * 10, ebitdaMargin: 20, taxRate: 25, capexPercent: 5, nwcPercent: 10 }))
    const r = calculateDcf({ forecast, wacc: 10, terminalGrowth: 2, terminalMethod: 'gordon', exitMultiple: 8, netDebt: 0, cash: 0 })
    const pie = buildDcfCharts(r).find((c) => c.type === 'pie')!
    const total = pie.series[0].data.reduce((s, d) => s + d.y, 0)
    expect(total).toBeCloseTo(r.enterpriseValue, 6)
  })

  it('income tax pie sums to gross income', () => {
    const input = { country: 'US' as const, taxYear: 2026, jurisdictionId: 'texas', filingStatus: 'single' as const, grossIncome: 90000, pretaxDeductions: 0, useStandardDeduction: true }
    const r = calculateIncomeTax(input)
    const charts = buildIncomeTaxCharts(r)
    const pie = charts.find((c) => c.type === 'pie')!
    expect(pie.series[0].data.reduce((s, d) => s + d.y, 0)).toBeCloseTo(90000, 2)
    expect(charts.some((c) => c.type === 'bar')).toBe(true)
  })
})
