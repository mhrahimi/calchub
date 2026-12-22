import type { SankeyData, SankeyRole } from '@/calculators/types'

export interface SankeyLayoutOptions {
  width: number
  height: number
  nodeWidth?: number
  nodePadding?: number
  /** Drop nodes marked as detail, and the links that touch them. */
  compact?: boolean
  /** Smallest drawn node height, so tiny amounts stay visible. */
  minNodeHeight?: number
}

export interface SankeyBox {
  id: string
  label: string
  role: SankeyRole
  /** Index among the columns that are present, starting at 0. */
  column: number
  value: number
  x: number
  y: number
  width: number
  height: number
  detail: boolean
}

export interface SankeyRibbon {
  source: string
  target: string
  value: number
  thickness: number
  /** Center of the ribbon where it leaves the source and enters the target. */
  y0: number
  y1: number
  x0: number
  x1: number
  path: string
}

export interface SankeyLayout {
  nodes: SankeyBox[]
  links: SankeyRibbon[]
  columns: number
  /** Dollars per pixel of ribbon thickness. */
  scale: number
}

const EPSILON = 1e-9

/** Keep valid links between nodes that exist; merge duplicates; ignore loops and non-positive values. */
function clean(data: SankeyData, compact: boolean) {
  const nodes = data.nodes.filter((node) => !(compact && node.detail))
  const ids = new Set(nodes.map((node) => node.id))
  const merged = new Map<string, { source: string; target: string; value: number }>()
  for (const link of data.links) {
    if (!(link.value > EPSILON) || !Number.isFinite(link.value)) continue
    if (link.source === link.target) continue
    if (!ids.has(link.source) || !ids.has(link.target)) continue
    const key = `${link.source}\u0000${link.target}`
    const existing = merged.get(key)
    if (existing) existing.value += link.value
    else merged.set(key, { ...link })
  }
  const links = [...merged.values()]
  const used = new Set<string>()
  for (const link of links) {
    used.add(link.source)
    used.add(link.target)
  }
  return { nodes: nodes.filter((node) => used.has(node.id)), links }
}

function barycenter(ids: string[], neighbours: (id: string) => { id: string; weight: number }[], position: Map<string, number>) {
  const keys = new Map<string, number>()
  ids.forEach((id, index) => {
    const near = neighbours(id).filter((item) => position.has(item.id))
    const total = near.reduce((sum, item) => sum + item.weight, 0)
    keys.set(id, total > 0 ? near.reduce((sum, item) => sum + (position.get(item.id) ?? 0) * item.weight, 0) / total : index)
  })
  return [...ids].sort((a, b) => (keys.get(a) ?? 0) - (keys.get(b) ?? 0))
}

/**
 * Lays out a layered flow diagram. Nodes sit in fixed columns taken from the data, including end nodes,
 * so spending categories line up even when some of them have no outgoing flow.
 */
export function layoutSankey(data: SankeyData, options: SankeyLayoutOptions): SankeyLayout {
  const nodeWidth = options.nodeWidth ?? 12
  const padding = options.nodePadding ?? 10
  const minHeight = options.minNodeHeight ?? 2
  const { nodes: kept, links: keptLinks } = clean(data, Boolean(options.compact))
  if (kept.length === 0) return { nodes: [], links: [], columns: 0, scale: 0 }

  const columnNumbers = [...new Set(kept.map((node) => node.column))].sort((a, b) => a - b)
  const columnIndex = new Map(columnNumbers.map((column, index) => [column, index]))
  const columnCount = columnNumbers.length
  const byId = new Map(kept.map((node) => [node.id, node]))

  const incoming = new Map<string, { id: string; weight: number }[]>()
  const outgoing = new Map<string, { id: string; weight: number }[]>()
  const inSum = new Map<string, number>()
  const outSum = new Map<string, number>()
  for (const link of keptLinks) {
    incoming.set(link.target, [...(incoming.get(link.target) ?? []), { id: link.source, weight: link.value }])
    outgoing.set(link.source, [...(outgoing.get(link.source) ?? []), { id: link.target, weight: link.value }])
    inSum.set(link.target, (inSum.get(link.target) ?? 0) + link.value)
    outSum.set(link.source, (outSum.get(link.source) ?? 0) + link.value)
  }
  const valueOf = (id: string) => Math.max(inSum.get(id) ?? 0, outSum.get(id) ?? 0)

  const columns: string[][] = columnNumbers.map((column) => kept.filter((node) => node.column === column).map((node) => node.id))

  // Order nodes in each column to reduce crossings: sweep forward and backward on neighbour positions.
  for (let sweep = 0; sweep < 4; sweep++) {
    const forward = sweep % 2 === 0
    const order = forward ? columns.keys() : [...columns.keys()].reverse()
    for (const c of order) {
      const ref = forward ? c - 1 : c + 1
      if (ref < 0 || ref >= columnCount) continue
      const position = new Map<string, number>()
      columns[ref].forEach((id, index) => position.set(id, index))
      columns[c] = barycenter(columns[c], (id) => (forward ? incoming : outgoing).get(id) ?? [], position)
    }
  }

  // One shared scale so equal amounts have equal thickness in every column.
  let scale = Infinity
  columns.forEach((ids) => {
    const total = ids.reduce((sum, id) => sum + valueOf(id), 0)
    const room = options.height - padding * Math.max(0, ids.length - 1)
    if (total > 0) scale = Math.min(scale, Math.max(room, 1) / total)
  })
  if (!Number.isFinite(scale) || scale <= 0) scale = 1

  const heightOf = (id: string) => Math.max(minHeight, valueOf(id) * scale)
  const boxes = new Map<string, SankeyBox>()
  const span = columnCount > 1 ? (options.width - nodeWidth) / (columnCount - 1) : 0
  columns.forEach((ids, c) => {
    const total = ids.reduce((sum, id) => sum + heightOf(id), 0) + padding * Math.max(0, ids.length - 1)
    let y = Math.max(0, (options.height - total) / 2)
    for (const id of ids) {
      const node = byId.get(id)!
      const height = heightOf(id)
      boxes.set(id, {
        id,
        label: node.label,
        role: node.role,
        column: columnIndex.get(node.column) ?? c,
        value: valueOf(id),
        x: c * span,
        y,
        width: nodeWidth,
        height,
        detail: Boolean(node.detail),
      })
      y += height + padding
    }
  })

  // Pull nodes toward the weighted center of their neighbours, then separate any that overlap.
  const separate = (ids: string[]) => {
    const sorted = [...ids].sort((a, b) => boxes.get(a)!.y - boxes.get(b)!.y)
    let cursor = 0
    for (const id of sorted) {
      const box = boxes.get(id)!
      if (box.y < cursor) box.y = cursor
      cursor = box.y + box.height + padding
    }
    let limit = options.height
    for (const id of [...sorted].reverse()) {
      const box = boxes.get(id)!
      if (box.y + box.height > limit) box.y = limit - box.height
      limit = box.y - padding
    }
    cursor = 0
    for (const id of sorted) {
      const box = boxes.get(id)!
      if (box.y < cursor) box.y = cursor
      cursor = box.y + box.height + padding
    }
  }
  const pull = (id: string, neighbours: { id: string; weight: number }[]) => {
    const total = neighbours.reduce((sum, item) => sum + item.weight, 0)
    if (total <= 0) return
    const box = boxes.get(id)!
    const target = neighbours.reduce((sum, item) => {
      const other = boxes.get(item.id)!
      return sum + (other.y + other.height / 2) * item.weight
    }, 0) / total
    box.y += (target - (box.y + box.height / 2)) * 0.8
  }
  for (let pass = 0; pass < 6; pass++) {
    for (let c = 1; c < columnCount; c++) {
      columns[c].forEach((id) => pull(id, incoming.get(id) ?? []))
      separate(columns[c])
    }
    for (let c = columnCount - 2; c >= 0; c--) {
      columns[c].forEach((id) => pull(id, outgoing.get(id) ?? []))
      separate(columns[c])
    }
  }

  // Stack ribbons along each node, ordered by where they go so they do not cross needlessly.
  const outOffset = new Map<string, number>()
  const inOffset = new Map<string, number>()
  const ribbons: SankeyRibbon[] = []
  const sortedLinks = [...keptLinks]
  const outOrder = (link: { source: string; target: string }) => boxes.get(link.target)!.y
  const inOrder = (link: { source: string; target: string }) => boxes.get(link.source)!.y
  const outPlacement = new Map<string, number>()
  const inPlacement = new Map<string, number>()
  for (const id of boxes.keys()) {
    let offset = 0
    for (const link of sortedLinks.filter((item) => item.source === id).sort((a, b) => outOrder(a) - outOrder(b))) {
      outPlacement.set(`${link.source}\u0000${link.target}`, offset)
      offset += link.value * scale
    }
    outOffset.set(id, offset)
    offset = 0
    for (const link of sortedLinks.filter((item) => item.target === id).sort((a, b) => inOrder(a) - inOrder(b))) {
      inPlacement.set(`${link.source}\u0000${link.target}`, offset)
      offset += link.value * scale
    }
    inOffset.set(id, offset)
  }
  for (const link of sortedLinks) {
    const from = boxes.get(link.source)!
    const to = boxes.get(link.target)!
    const key = `${link.source}\u0000${link.target}`
    const thickness = Math.max(link.value * scale, 0.5)
    // A node drawn taller than its flow (because of the minimum height) centers its ribbons.
    const fromShift = Math.max(0, (from.height - (outOffset.get(from.id) ?? 0)) / 2)
    const toShift = Math.max(0, (to.height - (inOffset.get(to.id) ?? 0)) / 2)
    const y0 = from.y + fromShift + (outPlacement.get(key) ?? 0) + thickness / 2
    const y1 = to.y + toShift + (inPlacement.get(key) ?? 0) + thickness / 2
    const x0 = from.x + from.width
    const x1 = to.x
    const mid = (x0 + x1) / 2
    ribbons.push({
      source: link.source,
      target: link.target,
      value: link.value,
      thickness,
      x0,
      x1,
      y0,
      y1,
      path: `M${x0.toFixed(2)},${y0.toFixed(2)}C${mid.toFixed(2)},${y0.toFixed(2)} ${mid.toFixed(2)},${y1.toFixed(2)} ${x1.toFixed(2)},${y1.toFixed(2)}`,
    })
  }

  return { nodes: [...boxes.values()], links: ribbons, columns: columnCount, scale: 1 / scale }
}
