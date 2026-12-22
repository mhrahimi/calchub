import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { jsPDF } from 'jspdf'
import { describe, expect, it } from 'vitest'
import { buildBudgetCharts, calculateBudget } from '@/calculators/finance/budget/calculate'
import { defaultOptions, exampleBudget } from '@/calculators/finance/budget/defaults'
import type { ChartData } from '@/calculators/types'
import { drawChart } from '@/exports/drawChart'
import { ChartPanel } from './ChartPanel'

const NOW = new Date(2026, 5, 15)

function sankey(showLines = false): ChartData {
  const input = exampleBudget(NOW)
  input.options = { ...defaultOptions(), showLines }
  return buildBudgetCharts(calculateBudget(input)).find((chart) => chart.type === 'sankey')!
}

describe('SankeyChart', () => {
  it('renders nodes, ribbons and an accessible data table through the chart panel', () => {
    const html = renderToStaticMarkup(createElement(ChartPanel, { data: sankey() }))
    expect(html).toContain('Where your money goes (per month)')
    expect(html).toContain('Housing')
    expect(html).toContain('Take-home pay')
    expect(html).toContain('View chart data')
    expect(html).toContain('<th class="text-left p-2">From</th>')
    expect(html).toContain('aria-label="Chart legend"')
    expect(html).not.toMatch(/NaN|undefined/)
    expect((html.match(/<path /g) ?? []).length).toBe(sankey().flows!.links.length)
  })

  it('shows individual lines when they are part of the data', () => {
    const html = renderToStaticMarkup(createElement(ChartPanel, { data: sankey(true) }))
    expect(html).toContain('Groceries')
    expect(html).toContain('Streaming')
  })

  it('says so when there is nothing to draw', () => {
    const html = renderToStaticMarkup(createElement(ChartPanel, { data: { type: 'sankey', title: 'Flows', series: [], flows: { nodes: [], links: [] } } }))
    expect(html).toContain('No flows to show yet')
  })
})

describe('sankey in PDF reports', () => {
  it('draws ribbons and nodes inside the chart block without line items', () => {
    const fills: number[][] = []
    const texts: string[] = []
    const polygons: unknown[] = []
    const fake = new Proxy(
      {
        rect: (...args: unknown[]) => fills.push(args.slice(0, 4) as number[]),
        text: (value: string) => texts.push(String(value)),
        lines: (...args: unknown[]) => polygons.push(args),
        getTextWidth: (value: string) => value.length * 4,
      },
      { get: (target, key) => (key in target ? target[key as keyof typeof target] : () => {}) },
    ) as unknown as jsPDF
    const chart = sankey(true)
    const used = drawChart(fake, chart, 44, 60, 524)
    expect(used).toBeGreaterThan(200)
    expect(polygons).toHaveLength(chart.flows!.links.filter((link) => !chart.flows!.nodes.find((node) => node.id === link.target)?.detail).length)
    expect(texts).toContain('Where your money goes (per month)')
    expect(texts).toContain('Housing')
    expect(texts).not.toContain('Groceries')
    for (const [x, y, w, h] of fills) {
      expect(Number.isFinite(x + y + w + h)).toBe(true)
      expect(x).toBeGreaterThanOrEqual(0)
      expect(x + w).toBeLessThanOrEqual(44 + 524 + 1e-6)
    }
  })
})
