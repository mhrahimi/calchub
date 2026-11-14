import { useContext } from 'react'
import type { BracketSlice } from '@/calculators/finance/salary/types'
import { SnapshotFormatContext, useSnapshotCurrency } from './SnapshotFormat'
import { displayNumber } from '@/utils/numberFormat'
import { cn } from '@/utils/cn'

type RegionalKind = 'progressive' | 'flat' | 'none'

interface LayerInput {
  label: string
  taxableIncome: number
  tax: number
  slices: BracketSlice[]
  kind?: RegionalKind
  emptyLabel?: string
  /** CSS color used for filled segment */
  fill: string
  /** Light track background mix strength */
  trackMix: number
}

interface BracketLadderProps {
  federal: {
    taxableIncome: number
    tax: number
    slices: BracketSlice[]
  }
  regional: {
    taxableIncome: number
    tax: number
    slices: BracketSlice[]
    kind: RegionalKind
    emptyLabel?: string
  }
}

function formatBound(value: number, locale: string): string {
  if (!Number.isFinite(value) || value === Infinity) return '∞'
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

function rateLabel(rate: number, locale: string): string {
  return `${displayNumber(rate * 100, locale, rate * 100 >= 10 ? 1 : 2)}%`
}

function currentSlice(slices: BracketSlice[], taxableIncome: number): BracketSlice | undefined {
  const lastFilled = [...slices].reverse().find((s) => s.taxableInBracket > 0)
  return slices.find((s) => taxableIncome >= s.lower && taxableIncome < s.upper) ?? lastFilled
}

function headroom(slice: BracketSlice | undefined, taxableIncome: number): number | null {
  if (!slice || !Number.isFinite(slice.upper) || slice.upper === Infinity) return null
  return Math.max(0, slice.upper - taxableIncome)
}

function layerScaleHints(slices: BracketSlice[], taxableIncome: number): number {
  const finiteCaps = slices
    .map((s) => s.upper)
    .filter((u) => Number.isFinite(u) && u !== Infinity) as number[]
  const current = currentSlice(slices, taxableIncome)
  const nextCap =
    current && Number.isFinite(current.upper) && current.upper !== Infinity ? current.upper : 0
  return Math.max(taxableIncome, nextCap, finiteCaps[0] ?? 0, 1)
}

function axisTicks(scaleMax: number): number[] {
  const rough = scaleMax / 4
  const magnitude = 10 ** Math.floor(Math.log10(Math.max(rough, 1)))
  const step = Math.max(magnitude, Math.ceil(rough / magnitude) * magnitude)
  const ticks: number[] = [0]
  for (let v = step; v < scaleMax - step * 0.15; v += step) ticks.push(v)
  ticks.push(scaleMax)
  return ticks
}

function Marker({
  pct,
  label,
  color,
}: {
  pct: number
  label?: string
  color: string
}) {
  return (
    <div
      className="pointer-events-none absolute -top-5 z-10 flex -translate-x-1/2 flex-col items-center"
      style={{ left: `${pct}%` }}
    >
      {label ? (
        <span
          className="mb-0.5 whitespace-nowrap rounded-md px-1.5 py-0.5 text-[10px] font-medium text-white"
          style={{ background: color }}
        >
          {label}
        </span>
      ) : null}
      <span className="h-2.5 w-px" style={{ background: color }} aria-hidden="true" />
    </div>
  )
}

function Track({
  layer,
  scaleMax,
  locale,
  money,
  markerLabel,
  showMarker = true,
}: {
  layer: LayerInput
  scaleMax: number
  locale: string
  money: (n: number) => string
  markerLabel?: string
  showMarker?: boolean
}) {
  const kind = layer.kind ?? 'progressive'
  const markerPct = Math.min(100, Math.max(0, (layer.taxableIncome / scaleMax) * 100))
  const current = currentSlice(layer.slices, layer.taxableIncome)

  if (kind === 'none' || (layer.slices.length === 0 && kind !== 'flat')) {
    return (
      <div className="space-y-1.5">
        <div className="flex items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-text-primary">{layer.label}</span>
          <span className="text-text-secondary">{layer.emptyLabel ?? 'No income tax'}</span>
        </div>
        <div className="h-8 rounded-lg border border-dashed border-border bg-surface-lighter/60" aria-hidden="true" />
      </div>
    )
  }

  if (kind === 'flat' && layer.slices.length <= 1) {
    const rate = layer.slices[0]?.rate ?? 0
    const fillPct = Math.min(100, (layer.taxableIncome / scaleMax) * 100)
    return (
      <div className="space-y-1.5">
        <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
          <span className="font-medium text-text-primary">
            {layer.label}
            <span className="ml-2 font-normal text-text-secondary">
              Flat {rateLabel(rate, locale)} · tax {money(layer.tax)}
            </span>
          </span>
          <span className="text-text-secondary tabular-nums">Taxable {money(layer.taxableIncome)}</span>
        </div>
        <div className="relative pt-1">
          {showMarker ? <Marker pct={markerPct} label={markerLabel} color={layer.fill} /> : null}
          <div
            className="relative h-8 overflow-hidden rounded-lg border border-border"
            style={{ background: `color-mix(in srgb, ${layer.fill} ${layer.trackMix}%, white)` }}
            role="img"
            aria-label={`${layer.label} flat rate ${rateLabel(rate, locale)}`}
          >
            <div
              className="absolute inset-y-0 left-0"
              style={{ width: `${fillPct}%`, background: layer.fill, opacity: 0.72 }}
              aria-hidden="true"
            />
            <span className="relative z-[1] flex h-full items-center justify-center text-[10px] font-semibold text-text-primary">
              {rateLabel(rate, locale)}
            </span>
          </div>
        </div>
      </div>
    )
  }

  const room = headroom(current, layer.taxableIncome)

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline justify-between gap-2 text-xs">
        <span className="font-medium text-text-primary">
          {layer.label}
          {current ? (
            <span className="ml-2 font-normal text-text-secondary">
              {rateLabel(current.rate, locale)} bracket · tax {money(layer.tax)}
              {room !== null ? ` · ${money(room)} to next` : ''}
            </span>
          ) : null}
        </span>
        <span className="text-text-secondary tabular-nums">Taxable {money(layer.taxableIncome)}</span>
      </div>
      <div className="relative pt-1">
        {showMarker ? <Marker pct={markerPct} label={markerLabel} color={layer.fill} /> : null}
        <div
          className="flex h-8 overflow-hidden rounded-lg border border-border"
          role="img"
          aria-label={`${layer.label} bracket position`}
        >
          {layer.slices.map((slice, index) => {
            const spanEnd = Number.isFinite(slice.upper) ? Math.min(slice.upper, scaleMax) : scaleMax
            const widthPct = Math.max(0, ((spanEnd - slice.lower) / scaleMax) * 100)
            if (widthPct <= 0) return null
            const filled = Math.min(slice.taxableInBracket, Math.max(0, spanEnd - slice.lower))
            const fillPct = spanEnd > slice.lower ? (filled / (spanEnd - slice.lower)) * 100 : 0
            const isCurrent = current === slice
            return (
              <div
                key={`${layer.label}-${slice.lower}-${slice.rate}`}
                className={cn(
                  'relative min-w-0 border-r border-white/70 last:border-r-0',
                  isCurrent && 'ring-2 ring-inset ring-text-primary/35',
                )}
                style={{
                  width: `${widthPct}%`,
                  background: `color-mix(in srgb, ${layer.fill} ${layer.trackMix + index * 8}%, white)`,
                }}
                title={`${rateLabel(slice.rate, locale)} · ${formatBound(slice.lower, locale)}–${formatBound(slice.upper, locale)} · taxed ${money(slice.taxInBracket)}`}
              >
                <div
                  className="absolute inset-y-0 left-0"
                  style={{ width: `${fillPct}%`, background: layer.fill, opacity: 0.7 }}
                  aria-hidden="true"
                />
                <span className="relative z-[1] flex h-full items-center justify-center px-0.5 text-[10px] font-semibold text-text-primary">
                  {widthPct >= 7 ? rateLabel(slice.rate, locale) : ''}
                </span>
              </div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export function BracketLadder({ federal, regional }: BracketLadderProps) {
  const p = useContext(SnapshotFormatContext)
  const locale = p?.locale ?? 'en-US'
  const money = useSnapshotCurrency()

  const federalLayer: LayerInput = {
    label: 'Federal',
    taxableIncome: federal.taxableIncome,
    tax: federal.tax,
    slices: federal.slices,
    fill: 'var(--color-primary)',
    trackMix: 14,
  }
  const regionalLayer: LayerInput = {
    label: 'State / provincial',
    taxableIncome: regional.taxableIncome,
    tax: regional.tax,
    slices: regional.slices,
    kind: regional.kind,
    emptyLabel: regional.emptyLabel,
    fill: '#9B6C32',
    trackMix: 16,
  }

  const scaleMax = Math.max(
    layerScaleHints(federal.slices, federal.taxableIncome),
    regional.kind === 'none' ? 0 : layerScaleHints(regional.slices, regional.taxableIncome),
    federal.taxableIncome,
    regional.taxableIncome,
    1,
  )

  const fedCurrent = currentSlice(federal.slices, federal.taxableIncome)
  const regCurrent =
    regional.kind === 'none' ? undefined : currentSlice(regional.slices, regional.taxableIncome)
  const combinedMarginal = (fedCurrent?.rate ?? 0) + (regCurrent?.rate ?? 0)
  const incomeTax = federal.tax + regional.tax
  const ticks = axisTicks(scaleMax)

  const incomesClose =
    regional.kind === 'none' ||
    Math.abs(federal.taxableIncome - regional.taxableIncome) <= Math.max(1, scaleMax * 0.01)

  return (
    <section className="space-y-4 py-4 border-b border-border/70" aria-label="Tax brackets">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold text-sm text-text-primary">Tax brackets</h3>
          <p className="mt-1 text-xs text-text-secondary max-w-xl">
            Where taxable income sits in federal and state/provincial rates. Filled segments are income already taxed in that bracket.
          </p>
        </div>
        <dl className="grid grid-cols-2 gap-x-5 gap-y-1 text-xs sm:text-right">
          <div>
            <dt className="text-text-secondary">Combined marginal</dt>
            <dd className="font-semibold tabular-nums text-text-primary">{rateLabel(combinedMarginal, locale)}</dd>
          </div>
          <div>
            <dt className="text-text-secondary">Income tax</dt>
            <dd className="font-semibold tabular-nums text-text-primary">{money(incomeTax)}</dd>
          </div>
          <div className="col-span-2 text-text-secondary">
            {fedCurrent ? `Federal ${rateLabel(fedCurrent.rate, locale)}` : 'Federal —'}
            {' + '}
            {regional.kind === 'none'
              ? 'no regional tax'
              : regCurrent
                ? `regional ${rateLabel(regCurrent.rate, locale)}`
                : 'regional —'}
          </div>
        </dl>
      </div>

      <div className="space-y-5">
        <Track
          layer={federalLayer}
          scaleMax={scaleMax}
          locale={locale}
          money={money}
          markerLabel={incomesClose ? 'You are here' : 'Federal'}
        />
        <Track
          layer={regionalLayer}
          scaleMax={scaleMax}
          locale={locale}
          money={money}
          markerLabel={incomesClose ? undefined : 'Regional'}
          showMarker={!incomesClose}
        />

        <div className="relative h-4 text-[10px] text-text-muted" aria-hidden="true">
          {ticks.map((tick) => (
            <span
              key={tick}
              className="absolute -translate-x-1/2 tabular-nums first:translate-x-0 last:translate-x-[-100%]"
              style={{ left: `${(tick / scaleMax) * 100}%` }}
            >
              {formatBound(tick, locale)}
            </span>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[28rem] text-xs tabular-nums">
          <caption className="sr-only">Bracket detail for federal and regional income tax</caption>
          <thead>
            <tr className="text-left text-text-secondary border-b border-border/60">
              <th className="py-2 pr-3 font-medium">Layer</th>
              <th className="py-2 pr-3 font-medium">Range</th>
              <th className="py-2 pr-3 font-medium">Rate</th>
              <th className="py-2 pr-3 font-medium text-right">Taxed here</th>
              <th className="py-2 font-medium text-right">Tax in bracket</th>
            </tr>
          </thead>
          <tbody>
            {federal.slices.map((slice) => {
              const isCurrent = fedCurrent === slice
              return (
                <tr
                  key={`fed-${slice.lower}-${slice.rate}`}
                  className={cn('border-b border-border/40', isCurrent && 'bg-primary/5 text-text-primary font-medium')}
                >
                  <td className="py-1.5 pr-3">{isCurrent ? 'Federal · current' : 'Federal'}</td>
                  <td className="py-1.5 pr-3">
                    {formatBound(slice.lower, locale)}–{formatBound(slice.upper, locale)}
                  </td>
                  <td className="py-1.5 pr-3">{rateLabel(slice.rate, locale)}</td>
                  <td className="py-1.5 pr-3 text-right">
                    {slice.taxableInBracket > 0 ? money(slice.taxableInBracket) : '—'}
                  </td>
                  <td className="py-1.5 text-right">{slice.taxInBracket > 0 ? money(slice.taxInBracket) : '—'}</td>
                </tr>
              )
            })}
            {regional.kind === 'none' ? (
              <tr className="border-b border-border/40 text-text-secondary">
                <td className="py-1.5 pr-3">State / provincial</td>
                <td className="py-1.5 pr-3" colSpan={4}>
                  {regional.emptyLabel ?? 'No income tax in this jurisdiction.'}
                </td>
              </tr>
            ) : (
              regional.slices.map((slice) => {
                const isCurrent = regCurrent === slice
                return (
                  <tr
                    key={`reg-${slice.lower}-${slice.rate}`}
                    className={cn('border-b border-border/40', isCurrent && 'font-medium text-text-primary')}
                    style={isCurrent ? { background: 'color-mix(in srgb, #9B6C32 8%, white)' } : undefined}
                  >
                    <td className="py-1.5 pr-3">{isCurrent ? 'Regional · current' : 'Regional'}</td>
                    <td className="py-1.5 pr-3">
                      {formatBound(slice.lower, locale)}–{formatBound(slice.upper, locale)}
                    </td>
                    <td className="py-1.5 pr-3">{rateLabel(slice.rate, locale)}</td>
                    <td className="py-1.5 pr-3 text-right">
                      {slice.taxableInBracket > 0 ? money(slice.taxableInBracket) : '—'}
                    </td>
                    <td className="py-1.5 text-right">{slice.taxInBracket > 0 ? money(slice.taxInBracket) : '—'}</td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  )
}
