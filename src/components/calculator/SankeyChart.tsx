import { useContext, useMemo, useState, useSyncExternalStore } from 'react'
import type { ChartData } from '@/calculators/types'
import { ErrorBoundary } from '@/components/ErrorBoundary'
import { layoutSankey } from '@/utils/sankeyLayout'
import { SANKEY_ROLE_COLORS, labelLines, ribbonColor, sankeyHeight, sankeyLegend, truncateLabel } from '@/utils/sankeyStyle'
import { SnapshotFormatContext, useSnapshotCurrency } from './SnapshotFormat'

const SM_QUERY = '(min-width: 640px)'
const MARGIN_LEFT = 126
const MARGIN_RIGHT = 156
const MOBILE_MIN_WIDTH = 600

function subscribeSm(onChange: () => void) {
  const mq = window.matchMedia(SM_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

function SankeyChartInner({ data }: { data: ChartData }) {
  const provenance = useContext(SnapshotFormatContext)
  const locale = provenance?.locale ?? 'en-US'
  const money = useSnapshotCurrency()
  const desktop = useSyncExternalStore(subscribeSm, () => window.matchMedia(SM_QUERY).matches, () => true)
  const [expanded, setExpanded] = useState(false)
  const flows = data.flows
  const hasDetail = Boolean(flows?.nodes.some((node) => node.detail))
  const compact = !desktop && !expanded
  const whole = useMemo(() => new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }), [locale])

  const layout = useMemo(() => {
    if (!flows) return null
    const visible = flows.nodes.filter((node) => !(compact && node.detail))
    const sizes = new Map<number, number>()
    for (const node of visible) sizes.set(node.column, (sizes.get(node.column) ?? 0) + 1)
    const height = sankeyHeight([...sizes.values()])
    const width = desktop ? 720 : MOBILE_MIN_WIDTH - MARGIN_LEFT - MARGIN_RIGHT + 90
    return { height, width, laid: layoutSankey(flows, { width, height, compact, nodePadding: 12 }) }
  }, [flows, compact, desktop])

  if (!flows || !layout || layout.laid.nodes.length === 0) {
    return (
      <figure className="min-w-0 py-5 border-b border-border/70">
        <figcaption className="mb-3"><h3 className="font-semibold text-sm">{data.title}</h3></figcaption>
        <p className="text-sm text-text-secondary">No flows to show yet. Add an income and some spending.</p>
      </figure>
    )
  }

  const { laid, height, width } = layout
  const totalWidth = width + MARGIN_LEFT + MARGIN_RIGHT
  const nameOf = (id: string) => laid.nodes.find((node) => node.id === id)?.label ?? id
  const legend = sankeyLegend(laid)
  const lines = labelLines(laid)
  const rows = [...flows.links].sort((a, b) => b.value - a.value)

  return (
    <figure className="min-w-0 py-5 border-b border-border/70">
      <figcaption className="flex flex-wrap items-center justify-between gap-2 mb-3">
        <h3 className="font-semibold text-sm">{data.title}</h3>
        <span className="text-xs text-text-secondary">Amounts in {provenance?.currency ?? 'your currency'}</span>
      </figcaption>
      <div className="min-w-0 w-full overflow-x-auto pb-3" data-testid="sankey-scroll">
        <svg
          viewBox={`0 0 ${totalWidth} ${height + 8}`}
          width={desktop ? '100%' : totalWidth}
          height={desktop ? undefined : height + 8}
          className="block max-w-full"
          style={desktop ? { height: 'auto' } : { minWidth: totalWidth }}
          aria-hidden="true"
          focusable="false"
        >
          <g transform={`translate(${MARGIN_LEFT},4)`}>
            <g fill="none">
              {laid.links.map((ribbon) => (
                <path
                  key={`${ribbon.source}>${ribbon.target}`}
                  d={ribbon.path}
                  stroke={ribbonColor(laid, ribbon.source, ribbon.target)}
                  strokeWidth={ribbon.thickness}
                  strokeOpacity={0.32}
                  className="transition-[stroke-opacity] hover:[stroke-opacity:0.6]"
                >
                  <title>{`${nameOf(ribbon.source)} to ${nameOf(ribbon.target)}: ${money(ribbon.value)}`}</title>
                </path>
              ))}
            </g>
            {laid.nodes.map((node) => {
              const first = node.column === 0
              const anchorEnd = first
              const x = anchorEnd ? node.x - 8 : node.x + node.width + 8
              const center = node.y + node.height / 2
              return (
                <g key={node.id}>
                  <rect x={node.x} y={node.y} width={node.width} height={node.height} rx={2} fill={SANKEY_ROLE_COLORS[node.role]}>
                    <title>{`${node.label}: ${money(node.value)}`}</title>
                  </rect>
                  <text
                    x={x}
                    y={lines.get(node.id) === 2 ? center - 6 : center + 4}
                    textAnchor={anchorEnd ? 'end' : 'start'}
                    fontSize={11}
                    fill="#1F2937"
                    stroke="#fff"
                    strokeWidth={3}
                    paintOrder="stroke"
                    strokeLinejoin="round"
                  >
                    {lines.get(node.id) === 2 ? (
                      <>
                        <tspan x={x} fontWeight={600}>{truncateLabel(node.label, 20)}</tspan>
                        <tspan x={x} dy={13} fill="#5B6475">{whole.format(node.value)}</tspan>
                      </>
                    ) : (
                      <>
                        <tspan fontWeight={600}>{truncateLabel(node.label, 18)}</tspan>
                        <tspan fill="#5B6475">{`  ${whole.format(node.value)}`}</tspan>
                      </>
                    )}
                  </text>
                </g>
              )
            })}
          </g>
        </svg>
      </div>
      {!desktop && hasDetail && (
        <button type="button" className="mt-2 text-xs text-primary py-2" aria-pressed={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? 'Hide line items' : 'Show line items'}
        </button>
      )}
      {!desktop && <p className="text-xs text-text-secondary mt-1">Scroll sideways to see the whole diagram.</p>}
      <ul aria-label="Chart legend" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-secondary mt-3">
        {legend.map((item) => (
          <li key={item.role} className="flex gap-2 items-center">
            <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: item.color }} />
            {item.label}
          </li>
        ))}
      </ul>
      <details className="mt-3 text-xs">
        <summary className="cursor-pointer text-primary min-h-11 flex items-center">View chart data</summary>
        <div className="overflow-auto max-h-64">
          <table className="w-full tabular-nums">
            <caption className="sr-only">{data.title}</caption>
            <thead>
              <tr>
                <th className="text-left p-2">From</th>
                <th className="text-left p-2">To</th>
                <th className="text-right p-2">Amount</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((link) => (
                <tr key={`${link.source}>${link.target}`} className="border-t border-border/60">
                  <th scope="row" className="text-left p-2 font-normal">{flows.nodes.find((node) => node.id === link.source)?.label ?? link.source}</th>
                  <td className="text-left p-2">{flows.nodes.find((node) => node.id === link.target)?.label ?? link.target}</td>
                  <td className="text-right p-2 whitespace-nowrap">{money(link.value)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  )
}

export function SankeyChart({ data }: { data: ChartData }) {
  return (
    <ErrorBoundary fallback={<p role="status" className="text-sm text-text-secondary">Chart unavailable. Use the result table below.</p>}>
      <SankeyChartInner data={data} />
    </ErrorBoundary>
  )
}
