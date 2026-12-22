import type { SankeyRole } from '@/calculators/types'
import type { SankeyLayout } from './sankeyLayout'

/** Role colors shared by the on-screen diagram and the PDF export. */
export const SANKEY_ROLE_COLORS: Record<SankeyRole, string> = {
  income: '#187766',
  pool: '#55738D',
  tax: '#B45E2B',
  need: '#163B8C',
  want: '#7553A6',
  saving: '#60752D',
  leftover: '#8996A8',
  shortfall: '#B3261E',
}

export const SANKEY_ROLE_LABELS: Record<SankeyRole, string> = {
  income: 'Income',
  pool: 'Take-home pay',
  tax: 'Taxes',
  need: 'Needs',
  want: 'Wants',
  saving: 'Saving and equity',
  leftover: 'Left over',
  shortfall: 'Shortfall',
}

const ROLE_ORDER: SankeyRole[] = ['income', 'pool', 'tax', 'need', 'want', 'saving', 'leftover', 'shortfall']

/** A ribbon takes the color of where the money goes, except when it flows into the take-home pool. */
export function ribbonColor(layout: SankeyLayout, source: string, target: string): string {
  const to = layout.nodes.find((node) => node.id === target)
  const from = layout.nodes.find((node) => node.id === source)
  const role = to && to.role !== 'pool' ? to.role : (from?.role ?? 'pool')
  return SANKEY_ROLE_COLORS[role]
}

export function sankeyLegend(layout: SankeyLayout): { role: SankeyRole; label: string; color: string }[] {
  const present = new Set(layout.nodes.map((node) => node.role))
  return ROLE_ORDER.filter((role) => present.has(role)).map((role) => ({ role, label: SANKEY_ROLE_LABELS[role], color: SANKEY_ROLE_COLORS[role] }))
}

export function truncateLabel(label: string, max = 22): string {
  return label.length > max ? `${label.slice(0, max - 1).trimEnd()}…` : label
}

/** Height that gives every node in the busiest column room for its label. */
export function sankeyHeight(columnSizes: number[]): number {
  const busiest = columnSizes.reduce((max, size) => Math.max(max, size), 0)
  return Math.max(260, Math.min(620, busiest * 34 + 60))
}

/**
 * Labels of tightly packed nodes share one line so neighbors never overlap.
 * A node gets a two-line label (name above amount) only when both neighbors in its column are far enough away.
 */
export function labelLines(layout: SankeyLayout, room = 28): Map<string, 1 | 2> {
  const result = new Map<string, 1 | 2>()
  const byColumn = new Map<number, SankeyLayout['nodes']>()
  for (const node of layout.nodes) byColumn.set(node.column, [...(byColumn.get(node.column) ?? []), node])
  for (const nodes of byColumn.values()) {
    const sorted = [...nodes].sort((a, b) => a.y - b.y)
    sorted.forEach((node, index) => {
      const center = node.y + node.height / 2
      const gaps = [sorted[index - 1], sorted[index + 1]].filter(Boolean).map((other) => Math.abs(other.y + other.height / 2 - center))
      result.set(node.id, gaps.every((gap) => gap >= room) ? 2 : 1)
    })
  }
  return result
}
