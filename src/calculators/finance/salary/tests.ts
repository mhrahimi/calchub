import { describe, it, expect } from 'vitest'
import { calculateSalary, explainSalary, buildSalaryCharts, buildSalaryTable } from './calculate'
import { resultMetadata } from '@/exports/resultMetadata'
import { defaultJurisdictionId } from '@/tax/guessJurisdiction'

describe('salary', () => {
  it('shows Quebec payroll and keeps method assumptions out of a prime banner', () => {
    const input = {
      amount: 100000,
      fromFrequency: 'annual' as const,
      toFrequency: 'monthly' as const,
      country: 'CA' as const,
      jurisdictionId: 'quebec',
    }
    const r = calculateSalary(input)
    expect(r.mode).toBe('take-home')
    expect(r.payrollTotal).toBe(6221)
    expect(r.payrollLabels).toContainEqual({ label: 'EI (Quebec)', amount: 895.7 })
    expect(r.coverage?.included.join(' ')).toContain('federal Quebec abatement')
    expect(r.coverage?.excluded).not.toContain('Payroll contributions and local taxes')
    expect(explainSalary(input, r).assumptions?.join(' ')).toContain('QPP, QPIP and EI')
    expect(explainSalary(input, r).assumptions?.join(' ')).not.toContain('Do not apply CPP/EI')
    const meta = resultMetadata('salary', r)
    expect(meta.status).toBe('approximate')
    expect(meta.warnings.join(' ')).not.toMatch(/Scoped illustrative estimate/)
    expect(meta.primaryResult).toBe('estimatedNetAnnual')
  })

  it('annualizes hourly pay and returns net for the selected frequency', () => {
    const r = calculateSalary({
      amount: 50,
      fromFrequency: 'hourly',
      toFrequency: 'annual',
      hoursPerWeek: 40,
      weeksPerYear: 52,
      country: 'US',
      jurisdictionId: 'texas',
      filingStatus: 'single',
    })
    expect(r.annualGross).toBe(104000)
    expect(r.convertedAmount).toBe(r.estimatedNetAnnual)
    expect(r.convertedAmount).toBeLessThan(104000)
  })

  it('converts annual net to monthly take-home', () => {
    const r = calculateSalary({
      amount: 120000,
      fromFrequency: 'annual',
      toFrequency: 'monthly',
      country: 'US',
      jurisdictionId: 'texas',
      filingStatus: 'single',
    })
    expect(r.convertedAmount).toBeCloseTo(r.estimatedNetAnnual / 12, 2)
    expect(r.toFrequency).toBe('monthly')
  })

  it('estimates take-home for US Texas (no state tax) with bracket payload', () => {
    const r = calculateSalary({
      amount: 100000,
      fromFrequency: 'annual',
      toFrequency: 'monthly',
      country: 'US',
      jurisdictionId: 'texas',
      filingStatus: 'single',
    })
    expect(r.regionalTax).toBe(0)
    expect(r.regionalTaxKind).toBe('none')
    expect(r.federalTax).toBeGreaterThan(0)
    expect(r.payrollTotal).toBeGreaterThan(0)
    expect(r.estimatedNetAnnual).toBeLessThan(100000)
    expect(r.federalBreakdown.length).toBeGreaterThan(0)
    expect(r.waterfall?.length).toBeGreaterThan(3)
    expect(r.takeHomeRate).toBeGreaterThan(0.5)
    expect(r.taxRateCurve.length).toBeGreaterThan(5)
    expect(r.taxRateMarker.gross).toBe(100000)
    expect(r.taxRateMarker.regional).toBe(0)
    expect(r.taxRateMarker.total).toBeCloseTo(r.federalTax / 100000, 3)
    expect(r.combinedBrackets.some((row) => row.current)).toBe(true)
    expect(r.combinedBrackets.every((row) => row.regionalRate === 0)).toBe(true)
  })

  it('estimates take-home for Canada Ontario with combined bracket shares', () => {
    const r = calculateSalary({
      amount: 80000,
      fromFrequency: 'annual',
      toFrequency: 'biweekly',
      country: 'CA',
      jurisdictionId: 'ontario',
    })
    expect(r.federalTax).toBeGreaterThan(0)
    expect(r.regionalTax).toBeGreaterThan(0)
    expect(r.payrollTotal).toBeGreaterThan(0)
    expect(r.regionalTaxKind).toBe('progressive')
    expect(r.taxRateMarker.total).toBeCloseTo((r.federalTax + r.regionalTax) / 80000, 3)
    const current = r.combinedBrackets.find((row) => row.current)
    expect(current).toBeTruthy()
    expect((current?.federalShare ?? 0) + (current?.regionalShare ?? 0)).toBeCloseTo(1, 5)
    expect(current?.cumulativeTax).toBeCloseTo(r.federalTax + r.regionalTax, 0)
  })

  it('builds a pie composition chart and a humanized frequency table', () => {
    const r = calculateSalary({
      amount: 90000,
      fromFrequency: 'annual',
      toFrequency: 'biweekly',
      country: 'CA',
      jurisdictionId: 'ontario',
    })
    const charts = buildSalaryCharts(r)
    expect(charts).toHaveLength(1)
    expect(charts[0].type).toBe('pie')
    expect(charts[0].series[0].data.some((d) => d.x === 'Estimated net')).toBe(true)

    const table = buildSalaryTable(r)
    expect(table.title).toBe('Estimated net by pay frequency')
    expect(table.rows[0].frequency).toBe('Biweekly · selected')
    expect(table.rows.some((row) => row.frequency === 'Monthly')).toBe(true)
  })
})

describe('defaultJurisdictionId', () => {
  it('maps known timezones to configured jurisdictions', () => {
    expect(defaultJurisdictionId('CA', 'America/Vancouver')).toBe('britishColumbia')
    expect(defaultJurisdictionId('CA', 'America/Toronto')).toBe('ontario')
    expect(defaultJurisdictionId('US', 'America/Los_Angeles')).toBe('california')
    expect(defaultJurisdictionId('US', 'America/New_York')).toBe('newYork')
  })

  it('falls back when timezone is unknown or country mismatches', () => {
    expect(defaultJurisdictionId('US', 'America/Vancouver')).toBe('texas')
    expect(defaultJurisdictionId('CA', 'Europe/London')).toBe('ontario')
  })

  it('applies payroll tax to pre-tax retirement contributions but not to benefit deductions (US)', () => {
    const base = { amount: 100000, fromFrequency: 'annual' as const, toFrequency: 'annual' as const, country: 'US' as const, jurisdictionId: 'texas', filingStatus: 'single' as const }
    const none = calculateSalary(base)
    const retirement = calculateSalary({ ...base, pretaxRetirement: 10000 })
    const benefits = calculateSalary({ ...base, pretaxDeductions: 10000 })
    expect(retirement.payrollTotal).toBe(none.payrollTotal)
    expect(benefits.payrollTotal).toBeLessThan(none.payrollTotal)
    expect(retirement.federalTax).toBeLessThan(none.federalTax)
    expect(retirement.federalTax).toBe(benefits.federalTax)
    expect(retirement.pretaxRetirement).toBe(10000)
    expect(retirement.estimatedNetAnnual).toBeCloseTo(none.annualGross - 10000 - retirement.federalTax - retirement.payrollTotal, 2)
  })

  it('keeps Canadian CPP and EI on gross earnings when contributing to an RRSP', () => {
    const base = { amount: 90000, fromFrequency: 'annual' as const, toFrequency: 'annual' as const, country: 'CA' as const, jurisdictionId: 'ontario' }
    const none = calculateSalary(base)
    const rrsp = calculateSalary({ ...base, pretaxRetirement: 9000 })
    expect(rrsp.payrollTotal).toBe(none.payrollTotal)
    expect(rrsp.federalTax).toBeLessThan(none.federalTax)
  })
})
