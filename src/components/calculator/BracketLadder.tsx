import { useContext, useSyncExternalStore } from 'react'
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceDot,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import type { SalaryResult } from '@/calculators/finance/salary/types'
import { SnapshotFormatContext, useSnapshotCurrency } from './SnapshotFormat'
import { displayNumber } from '@/utils/numberFormat'
import { cn } from '@/utils/cn'
import { ErrorBoundary } from '@/components/ErrorBoundary'

const SM_QUERY = '(min-width: 640px)'
function subscribeSm(onChange: () => void) {
  const mq = window.matchMedia(SM_QUERY)
  mq.addEventListener('change', onChange)
  return () => mq.removeEventListener('change', onChange)
}

const COLORS = {
  federal: '#55738D',
  regional: '#9B6C32',
  total: '#163B8C',
}

function formatBound(value: number, locale: string): string {
  if (!Number.isFinite(value) || value === Infinity) return '∞'
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

function pct(value: number, locale: string, digits = 1): string {
  return `${displayNumber(value * 100, locale, digits)}%`
}

function TaxBracketPanelInner({ result }: { result: SalaryResult }) {
  const p = useContext(SnapshotFormatContext)
  const locale = p?.locale ?? 'en-US'
  const money = useSnapshotCurrency()
  const desktop = useSyncExternalStore(
    subscribeSm,
    () => window.matchMedia(SM_QUERY).matches,
    () => false,
  )

  const rows = result.taxRateCurve.map((point) => ({
    gross: point.gross,
    Federal: roundPct(point.federal),
    'State / provincial': roundPct(point.regional),
    Total: roundPct(point.total),
  }))
  const marker = result.taxRateMarker
  const markerTotalPct = roundPct(marker.total)
  const height = desktop ? 300 : 250

  const moneyTick = (v: number) =>
    new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(v)
  const rateTick = (v: number) => `${displayNumber(v, locale, 0)}%`

  return (
    <section className="space-y-4 py-4 border-t border-border/70" aria-label="Tax brackets">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm text-text-primary">Tax brackets</h3>
          <p className="mt-1 text-xs text-text-secondary max-w-xl">
            Effective income-tax rate as annual gross rises. Total is federal plus state/provincial (payroll not included).
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-xs sm:text-right">
          <div>
            <dt className="text-text-secondary">Your total rate</dt>
            <dd className="font-semibold tabular-nums text-text-primary">{pct(marker.total, locale)}</dd>
          </div>
          <div>
            <dt className="text-text-secondary">At gross</dt>
            <dd className="font-semibold tabular-nums text-text-primary">{money(marker.gross)}</dd>
          </div>
          <div className="col-span-2 text-text-secondary">
            Federal {pct(marker.federal, locale)} · State/provincial {pct(marker.regional, locale)}
          </div>
        </dl>
      </div>

      <figure className="min-w-0">
        <div className="min-w-0 w-full" style={{ height }} aria-hidden="true">
          <ResponsiveContainer width="100%" height={height}>
            <LineChart data={rows} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid horizontal vertical={false} stroke="#E3E8F0" />
              <XAxis
                dataKey="gross"
                type="number"
                domain={['dataMin', 'dataMax']}
                tickFormatter={moneyTick}
                tick={{ fontSize: 11, fill: '#5B6475' }}
                tickLine={false}
                axisLine={false}
                minTickGap={36}
              />
              <YAxis
                width={desktop ? 44 : 36}
                tickFormatter={rateTick}
                tick={{ fontSize: 11, fill: '#5B6475' }}
                tickLine={false}
                axisLine={false}
                domain={[0, 'auto']}
              />
              <Tooltip
                labelFormatter={(v) => `Gross: ${money(Number(v))}`}
                formatter={(v: number, name: string) => [`${displayNumber(v, locale, 2)}%`, name]}
                contentStyle={{ border: '1px solid #E3E8F0', borderRadius: 8, fontSize: 12 }}
              />
              <ReferenceLine
                x={marker.gross}
                stroke="#9B6C32"
                strokeDasharray="4 4"
                label={{
                  value: 'Your salary',
                  position: 'insideTopLeft',
                  fill: '#5B6475',
                  fontSize: 11,
                }}
              />
              <Line
                type="monotone"
                dataKey="Federal"
                stroke={COLORS.federal}
                strokeWidth={1.6}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="State / provincial"
                stroke={COLORS.regional}
                strokeWidth={1.6}
                strokeDasharray="5 4"
                dot={false}
                isAnimationActive={false}
              />
              <Line
                type="monotone"
                dataKey="Total"
                stroke={COLORS.total}
                strokeWidth={3}
                dot={false}
                isAnimationActive={false}
              />
              <ReferenceDot
                x={marker.gross}
                y={markerTotalPct}
                r={5}
                fill={COLORS.total}
                stroke="#fff"
                strokeWidth={2}
              />
            </LineChart>
          </ResponsiveContainer>
        </div>
        <p className="text-xs text-text-secondary text-center -mt-1 mb-2">Annual gross income</p>
        <ul aria-label="Chart legend" className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-text-secondary">
          <li className="flex gap-2 items-center">
            <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: COLORS.federal }} />
            Federal
          </li>
          <li className="flex gap-2 items-center">
            <span className="inline-block w-5 border-t-2 border-dashed" style={{ borderColor: COLORS.regional }} />
            State / provincial
          </li>
          <li className="flex gap-2 items-center font-medium text-text-primary">
            <span className="inline-block w-5 border-t-[3px]" style={{ borderColor: COLORS.total }} />
            Total
          </li>
          <li className="flex gap-2 items-center">
            <span className="inline-block h-2.5 w-2.5 rounded-full" style={{ background: COLORS.total }} />
            Your salary · {pct(marker.total, locale)}
          </li>
        </ul>
      </figure>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[40rem] text-xs tabular-nums">
          <caption className="sr-only">Combined federal and regional tax brackets for your salary</caption>
          <thead>
            <tr className="text-left text-text-secondary border-b border-border/60">
              <th className="py-2 pr-3 font-medium">Gross range</th>
              <th className="py-2 pr-3 font-medium text-right">Combined</th>
              <th className="py-2 pr-3 font-medium text-right">Federal share</th>
              <th className="py-2 pr-3 font-medium text-right">Regional share</th>
              <th className="py-2 pr-3 font-medium text-right">Income here</th>
              <th className="py-2 pr-3 font-medium text-right">Tax here</th>
              <th className="py-2 pr-3 font-medium text-right">Cumulative tax</th>
              <th className="py-2 font-medium text-right">Cumulative %</th>
            </tr>
          </thead>
          <tbody>
            {result.combinedBrackets.map((row) => (
              <tr
                key={`${row.lower}-${row.upper}-${row.combinedRate}`}
                className={cn(
                  'border-b border-border/40',
                  row.current && 'bg-primary/5 font-medium text-text-primary',
                )}
              >
                <td className="py-1.5 pr-3 whitespace-nowrap">
                  {formatBound(row.lower, locale)}–{formatBound(row.upper, locale)}
                  {row.current ? ' · current' : ''}
                </td>
                <td className="py-1.5 pr-3 text-right">{pct(row.combinedRate, locale, 2)}</td>
                <td className="py-1.5 pr-3 text-right">
                  {row.combinedRate > 0
                    ? `${pct(row.federalShare, locale, 0)} (${pct(row.federalRate, locale, 2)})`
                    : '—'}
                </td>
                <td className="py-1.5 pr-3 text-right">
                  {row.combinedRate > 0
                    ? `${pct(row.regionalShare, locale, 0)} (${pct(row.regionalRate, locale, 2)})`
                    : '—'}
                </td>
                <td className="py-1.5 pr-3 text-right">
                  {row.incomeInBracket > 0 ? money(row.incomeInBracket) : '—'}
                </td>
                <td className="py-1.5 pr-3 text-right">
                  {row.taxInBracket > 0 ? money(row.taxInBracket) : '—'}
                </td>
                <td className="py-1.5 pr-3 text-right">{money(row.cumulativeTax)}</td>
                <td className="py-1.5 text-right">{pct(row.cumulativeEffective, locale)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  )
}

function roundPct(rate: number): number {
  return Math.round(rate * 10000) / 100
}

export function BracketLadder({ result }: { result: SalaryResult }) {
  return (
    <ErrorBoundary
      fallback={<p role="status" className="text-sm text-text-secondary">Tax bracket chart unavailable.</p>}
    >
      <TaxBracketPanelInner result={result} />
    </ErrorBoundary>
  )
}
