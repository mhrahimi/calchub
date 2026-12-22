import type { SankeyData, SankeyLink, SankeyNode, SankeyRole } from '@/calculators/types'
import { categoryMeta, BUDGET_CATEGORIES } from './categories'
import type { BudgetKind, BudgetLineResult, IncomeLineResult, MortgageSnapshot } from './types'

export interface FlowInput {
  incomes: IncomeLineResult[]
  lines: BudgetLineResult[]
  takeHome: number
  leftover: number
  extraPrincipal: number
  showLines: boolean
  /** The line that carries loan details, when there is one. */
  loanLineId?: string
  mortgage?: MortgageSnapshot | null
}

const KIND_ROLE: Record<BudgetKind, SankeyRole> = { need: 'need', want: 'want', saving: 'saving' }
const MIN = 0.005

function round2(n: number) {
  return Math.round((n + Number.EPSILON) * 100) / 100
}

/**
 * Money flowing from income to spending. Every link is annual dollars and the diagram balances:
 * what enters the take-home pool equals what leaves it for spending, saving and what is left over.
 */
export function buildFlows(input: FlowInput): SankeyData {
  const nodes = new Map<string, SankeyNode>()
  const links: SankeyLink[] = []
  const node = (id: string, label: string, column: number, role: SankeyRole, detail = false) => {
    if (!nodes.has(id)) nodes.set(id, { id, label, column, role, ...(detail ? { detail: true } : {}) })
  }
  const link = (source: string, target: string, value: number) => {
    const rounded = round2(value)
    if (rounded > MIN) links.push({ source, target, value: rounded })
  }

  node('pool', 'Take-home pay', 1, 'pool')

  for (const income of input.incomes) {
    const id = `inc:${income.id}`
    const label = income.label.trim() || 'Income'
    if (income.basis === 'gross' && income.annualGross != null) {
      node(id, label, 0, 'income')
      link(id, 'pool', income.takeHome)
      if (income.incomeTax > MIN) {
        node('tax:income', 'Income tax', 1, 'tax')
        link(id, 'tax:income', income.incomeTax)
      }
      if (income.payrollTax > MIN) {
        node('tax:payroll', 'Payroll taxes', 1, 'tax')
        link(id, 'tax:payroll', income.payrollTax)
      }
      if (income.retirement > MIN) {
        node('ret', 'Retirement (pre-tax)', 1, 'saving')
        link(id, 'ret', income.retirement)
      }
      if (income.benefits > MIN) {
        node('ben', 'Benefit premiums', 1, 'need')
        link(id, 'ben', income.benefits)
      }
    } else {
      node(id, label, 0, 'income')
      link(id, 'pool', income.takeHome)
    }
  }

  if (input.leftover < -MIN) {
    node('short', 'Shortfall', 0, 'shortfall')
    link('short', 'pool', -input.leftover)
  }

  const byCategory = new Map<string, BudgetLineResult[]>()
  for (const line of input.lines) {
    if (line.annual <= MIN) continue
    byCategory.set(line.category, [...(byCategory.get(line.category) ?? []), line])
  }
  for (const meta of BUDGET_CATEGORIES) {
    const lines = byCategory.get(meta.id)
    if (!lines) continue
    const total = lines.reduce((sum, line) => sum + line.annual, 0)
    const byKind = new Map<BudgetKind, number>()
    for (const line of lines) byKind.set(line.kind, (byKind.get(line.kind) ?? 0) + line.annual)
    const dominant = [...byKind].sort((a, b) => b[1] - a[1])[0][0]
    const id = `cat:${meta.id}`
    node(id, categoryMeta(meta.id).label, 2, KIND_ROLE[dominant])
    link('pool', id, total)
    if (!input.showLines) continue
    for (const line of lines) {
      const lineId = `line:${line.id}`
      node(lineId, line.label.trim() || categoryMeta(line.category).label, 3, KIND_ROLE[line.kind], true)
      link(id, lineId, line.annual)
      if (line.id === input.loanLineId && input.mortgage) loanBreakdown(line, lineId, input.mortgage, input.extraPrincipal, node, link)
    }
  }

  if (input.extraPrincipal > MIN) {
    node('extra', 'Extra mortgage principal', 2, 'saving')
    link('pool', 'extra', input.extraPrincipal)
  }
  if (input.leftover > MIN) {
    node('left', 'Left over', 2, 'leftover')
    link('pool', 'left', input.leftover)
  }

  const used = new Set<string>()
  for (const item of links) {
    used.add(item.source)
    used.add(item.target)
  }
  return { nodes: [...nodes.values()].filter((item) => used.has(item.id)), links }
}

function loanBreakdown(
  line: BudgetLineResult,
  lineId: string,
  mortgage: MortgageSnapshot,
  extraPrincipal: number,
  node: (id: string, label: string, column: number, role: SankeyRole, detail?: boolean) => void,
  link: (source: string, target: string, value: number) => void,
) {
  const firstYear = mortgage.years[1]
  if (!firstYear) return
  const escrow = Math.min(line.annual, mortgage.escrow * 12)
  const piAnnual = line.annual - escrow
  const principal = Math.max(0, firstYear.principal - extraPrincipal)
  const total = principal + firstYear.interest
  if (piAnnual <= MIN || total <= MIN) return
  const interestPart = (piAnnual * firstYear.interest) / total
  node('loan:interest', 'Mortgage interest', 4, 'need', true)
  node('loan:principal', 'Mortgage principal', 4, 'saving', true)
  link(lineId, 'loan:interest', interestPart)
  link(lineId, 'loan:principal', piAnnual - interestPart)
  if (escrow > MIN) {
    node('loan:escrow', 'Property tax and insurance', 4, 'need', true)
    link(lineId, 'loan:escrow', escrow)
  }
}
