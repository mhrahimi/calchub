import { priceBlackScholes } from '@/utils/blackScholes'
import type { BlackScholesInput, BlackScholesCalcResult } from './types'
import type { CalculationExplanation, ChartData, TableData } from '@/calculators/types'

export function calculateBlackScholes(input: BlackScholesInput): BlackScholesCalcResult {
  const params = {
    spot: input.spot,
    strike: input.strike,
    timeYears: input.timeYears,
    riskFreeRate: input.riskFreeRate / 100,
    volatility: input.volatility / 100,
    dividendYield: input.dividendYield / 100,
  }
  const r = priceBlackScholes(params)
  return {
    callPrice: r.callPrice,
    putPrice: r.putPrice,
    d1: r.d1,
    d2: r.d2,
    showGreeks: input.showGreeks,
    greeks: input.showGreeks ? r.greeks : undefined,
    chartParams: params,
  }
}

export function explainBlackScholes(input: BlackScholesInput, result: BlackScholesCalcResult): CalculationExplanation {
  const r = input.riskFreeRate / 100
  const q = input.dividendYield / 100
  const sigma = input.volatility / 100
  const money = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 4 })}`
  return {
    title: 'Black-Scholes-Merton',
    steps: [
      {
        label: 'd1',
        expression: `d1 = [ln(${input.spot}/${input.strike}) + (${r} − ${q} + ${sigma}²/2)×${input.timeYears}] / (${sigma}√${input.timeYears})`,
        result: result.d1.toFixed(4),
      },
      {
        label: 'd2',
        expression: `d2 = ${result.d1.toFixed(4)} − ${sigma}√${input.timeYears}`,
        result: result.d2.toFixed(4),
      },
      {
        label: 'Call',
        expression: `C = ${input.spot} e^{−${q}×${input.timeYears}} N(${result.d1.toFixed(4)}) − ${input.strike} e^{−${r}×${input.timeYears}} N(${result.d2.toFixed(4)})`,
        result: money(result.callPrice),
      },
      {
        label: 'Put',
        expression: `P = ${input.strike} e^{−${r}×${input.timeYears}} N(−${result.d2.toFixed(4)}) − ${input.spot} e^{−${q}×${input.timeYears}} N(−${result.d1.toFixed(4)})`,
        result: money(result.putPrice),
      },
    ],
    assumptions: [
      'European exercise only',
      'Constant volatility and interest rate',
      'Lognormal price diffusion',
      'No transaction costs',
    ],
  }
}

export function buildBlackScholesCharts(result: BlackScholesCalcResult): ChartData[] {
  const base = result.chartParams
  // Cover both the strike and the current stock price so the curve always spans today's position.
  const low = Math.min(base.strike, base.spot) * 0.5
  const high = Math.max(base.strike, base.spot) * 1.5
  const spots = Array.from({ length: 41 }, (_, i) => low + ((high - low) * i) / 40)
  const priced = spots.map((s) => ({ s, p: priceBlackScholes({ ...base, spot: s }) }))
  const vols = Array.from({ length: 21 }, (_, i) => 0.05 + (0.5 * i) / 20)
  const volPriced = vols.map((v) => ({ v, p: priceBlackScholes({ ...base, volatility: v }) }))
  return [
    {
      type: 'line',
      title: 'Option value vs. stock price',
      valueFormat: 'currency',
      xLabel: 'Stock price',
      yLabel: 'Option value',
      // Solid lines are today's theoretical value; dashed lines are the payoff if it expired right now.
      series: [
        { name: 'Call', data: priced.map(({ s, p }) => ({ x: s, y: p.callPrice })) },
        { name: 'Call at expiration', dashed: true, data: spots.map((s) => ({ x: s, y: Math.max(0, s - base.strike) })) },
        { name: 'Put', data: priced.map(({ s, p }) => ({ x: s, y: p.putPrice })) },
        { name: 'Put at expiration', dashed: true, data: spots.map((s) => ({ x: s, y: Math.max(0, base.strike - s) })) },
      ],
      annotations: [{ x: base.spot, label: `Current stock price` }],
    },
    {
      type: 'line',
      title: 'Option value vs. volatility',
      valueFormat: 'currency',
      xLabel: 'Volatility (%)',
      yLabel: 'Option value',
      series: [
        { name: 'Call', data: volPriced.map(({ v, p }) => ({ x: v * 100, y: p.callPrice })) },
        { name: 'Put', data: volPriced.map(({ v, p }) => ({ x: v * 100, y: p.putPrice })) },
      ],
    },
  ]
}

export function buildBlackScholesTable(result: BlackScholesCalcResult): TableData {
  const rows: Record<string, string | number>[] = [
    { greek: 'Call price', value: result.callPrice.toFixed(4) },
    { greek: 'Put price', value: result.putPrice.toFixed(4) },
  ]
  if (result.greeks) {
    rows.push(
      { greek: 'Delta (call)', value: result.greeks.deltaCall.toFixed(4) },
      { greek: 'Delta (put)', value: result.greeks.deltaPut.toFixed(4) },
      { greek: 'Gamma (change in delta per 1 unit of price)', value: result.greeks.gamma.toFixed(6) },
      { greek: 'Vega (per 1 point of volatility)', value: result.greeks.vega.toFixed(4) },
      { greek: 'Theta (call, per day)', value: result.greeks.thetaCall.toFixed(4) },
      { greek: 'Theta (put, per day)', value: result.greeks.thetaPut.toFixed(4) },
      { greek: 'Rho (call, per 1% rate)', value: result.greeks.rhoCall.toFixed(4) },
      { greek: 'Rho (put, per 1% rate)', value: result.greeks.rhoPut.toFixed(4) },
    )
  }
  return {
    title: 'Option prices and Greeks',
    columns: [
      { key: 'greek', label: 'Metric', align: 'left' },
      { key: 'value', label: 'Value', align: 'right' },
    ],
    rows,
  }
}
