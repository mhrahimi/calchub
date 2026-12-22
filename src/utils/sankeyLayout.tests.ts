import { describe, expect, it } from 'vitest'
import type { SankeyData } from '@/calculators/types'
import { layoutSankey } from './sankeyLayout'
import { labelLines } from './sankeyStyle'

const data: SankeyData = {
  nodes: [
    { id: 'a', label: 'Pay', column: 0, role: 'income' },
    { id: 'b', label: 'Side', column: 0, role: 'income' },
    { id: 'pool', label: 'Take-home', column: 1, role: 'pool' },
    { id: 'tax', label: 'Tax', column: 1, role: 'tax' },
    { id: 'rent', label: 'Rent', column: 2, role: 'need' },
    { id: 'fun', label: 'Fun', column: 2, role: 'want' },
    { id: 'left', label: 'Left over', column: 2, role: 'leftover' },
    { id: 'rent:interest', label: 'Interest', column: 3, role: 'need', detail: true },
    { id: 'rent:principal', label: 'Principal', column: 3, role: 'saving', detail: true },
  ],
  links: [
    { source: 'a', target: 'pool', value: 3000 },
    { source: 'a', target: 'tax', value: 800 },
    { source: 'b', target: 'pool', value: 200 },
    { source: 'pool', target: 'rent', value: 1500 },
    { source: 'pool', target: 'fun', value: 600 },
    { source: 'pool', target: 'left', value: 1100 },
    { source: 'rent', target: 'rent:interest', value: 1000 },
    { source: 'rent', target: 'rent:principal', value: 500 },
  ],
}
const size = { width: 720, height: 360 }

describe('layoutSankey', () => {
  it('keeps nodes in their fixed columns, end nodes included', () => {
    const layout = layoutSankey(data, size)
    const x = (id: string) => layout.nodes.find((node) => node.id === id)!.x
    expect(layout.columns).toBe(4)
    expect(x('a')).toBe(0)
    expect(x('pool')).toBe(x('tax'))
    expect(x('left')).toBe(x('rent'))
    expect(x('rent:interest')).toBe(size.width - 12)
    expect(x('tax')).toBeLessThan(x('left'))
  })

  it('sizes nodes in proportion to the money they carry, with one scale for all columns', () => {
    const layout = layoutSankey(data, size)
    const height = (id: string) => layout.nodes.find((node) => node.id === id)!.height
    expect(height('pool') / height('rent')).toBeCloseTo(3200 / 1500, 6)
    expect(height('rent')).toBeCloseTo(height('rent:interest') + height('rent:principal'), 6)
    expect(height('a') / height('b')).toBeCloseTo(3800 / 200, 6)
  })

  it('keeps nodes inside the drawing area without overlap', () => {
    const layout = layoutSankey(data, size)
    for (let column = 0; column < layout.columns; column++) {
      const nodes = layout.nodes.filter((node) => node.column === column).sort((a, b) => a.y - b.y)
      nodes.forEach((node, index) => {
        expect(node.y).toBeGreaterThanOrEqual(-1e-6)
        expect(node.y + node.height).toBeLessThanOrEqual(size.height + 1e-6)
        if (index > 0) expect(node.y).toBeGreaterThanOrEqual(nodes[index - 1].y + nodes[index - 1].height - 1e-6)
      })
    }
  })

  it('connects each ribbon to the edges of its nodes and fills a node with its ribbons', () => {
    const layout = layoutSankey(data, size)
    for (const ribbon of layout.links) {
      const from = layout.nodes.find((node) => node.id === ribbon.source)!
      const to = layout.nodes.find((node) => node.id === ribbon.target)!
      expect(ribbon.x0).toBe(from.x + from.width)
      expect(ribbon.x1).toBe(to.x)
      expect(ribbon.y0 - ribbon.thickness / 2).toBeGreaterThanOrEqual(from.y - 1e-6)
      expect(ribbon.y0 + ribbon.thickness / 2).toBeLessThanOrEqual(from.y + from.height + 1e-6)
      expect(ribbon.y1 - ribbon.thickness / 2).toBeGreaterThanOrEqual(to.y - 1e-6)
      expect(ribbon.y1 + ribbon.thickness / 2).toBeLessThanOrEqual(to.y + to.height + 1e-6)
      expect(ribbon.path.startsWith('M')).toBe(true)
    }
    const leaving = layout.links.filter((ribbon) => ribbon.source === 'pool').reduce((sum, ribbon) => sum + ribbon.thickness, 0)
    expect(leaving).toBeCloseTo(layout.nodes.find((node) => node.id === 'pool')!.height, 6)
  })

  it('does not overlap ribbons that share a node', () => {
    const layout = layoutSankey(data, size)
    const leaving = layout.links.filter((ribbon) => ribbon.source === 'pool').sort((a, b) => a.y0 - b.y0)
    leaving.forEach((ribbon, index) => {
      if (index > 0) expect(ribbon.y0 - ribbon.thickness / 2).toBeGreaterThanOrEqual(leaving[index - 1].y0 + leaving[index - 1].thickness / 2 - 1e-6)
    })
  })

  it('drops detail nodes and their links in compact form', () => {
    const layout = layoutSankey(data, { ...size, compact: true })
    expect(layout.columns).toBe(3)
    expect(layout.nodes.map((node) => node.id)).not.toContain('rent:interest')
    expect(layout.links.every((ribbon) => !ribbon.target.startsWith('rent:'))).toBe(true)
  })

  it('merges duplicate links and ignores invalid ones', () => {
    const messy: SankeyData = {
      nodes: [
        { id: 'a', label: 'A', column: 0, role: 'income' },
        { id: 'b', label: 'B', column: 1, role: 'need' },
        { id: 'orphan', label: 'Orphan', column: 1, role: 'want' },
      ],
      links: [
        { source: 'a', target: 'b', value: 40 },
        { source: 'a', target: 'b', value: 60 },
        { source: 'a', target: 'orphan', value: 0 },
        { source: 'a', target: 'missing', value: 10 },
        { source: 'b', target: 'b', value: 10 },
        { source: 'a', target: 'b', value: Number.NaN },
      ],
    }
    const layout = layoutSankey(messy, size)
    expect(layout.links).toHaveLength(1)
    expect(layout.links[0].value).toBe(100)
    expect(layout.nodes.map((node) => node.id).sort()).toEqual(['a', 'b'])
  })

  it('returns an empty layout without flows and keeps tiny amounts visible', () => {
    expect(layoutSankey({ nodes: [], links: [] }, size)).toEqual({ nodes: [], links: [], columns: 0, scale: 0 })
    const tiny = layoutSankey(
      {
        nodes: [
          { id: 'a', label: 'A', column: 0, role: 'income' },
          { id: 'b', label: 'B', column: 1, role: 'need' },
          { id: 'c', label: 'C', column: 1, role: 'want' },
        ],
        links: [
          { source: 'a', target: 'b', value: 100000 },
          { source: 'a', target: 'c', value: 1 },
        ],
      },
      size,
    )
    expect(tiny.nodes.find((node) => node.id === 'c')!.height).toBeGreaterThanOrEqual(2)
  })

  it('is deterministic', () => {
    expect(layoutSankey(data, size)).toEqual(layoutSankey(data, size))
  })

  it('puts the labels of tightly packed nodes on one line so they never overlap', () => {
    const many: SankeyData = {
      nodes: [
        { id: 'in', label: 'Pay', column: 0, role: 'income' },
        ...Array.from({ length: 9 }, (_, index) => ({ id: `n${index}`, label: `Line ${index}`, column: 1, role: 'need' as const })),
      ],
      links: Array.from({ length: 9 }, (_, index) => ({ source: 'in', target: `n${index}`, value: index === 0 ? 5000 : 40 })),
    }
    const laid = layoutSankey(many, { width: 400, height: 260, nodePadding: 12 })
    const lines = labelLines(laid)
    const column = laid.nodes.filter((node) => node.column === 1).sort((a, b) => a.y - b.y)
    for (let index = 1; index < column.length; index++) {
      const gap = column[index].y + column[index].height / 2 - (column[index - 1].y + column[index - 1].height / 2)
      const needed = Math.max(lines.get(column[index].id)!, lines.get(column[index - 1].id)!) === 2 ? 28 : 13
      expect(gap).toBeGreaterThanOrEqual(needed)
    }
    expect([...lines.values()]).toContain(1)
    expect(lines.get('in')).toBe(2)
  })
})
