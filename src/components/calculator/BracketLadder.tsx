import { useContext } from 'react'
import type { BracketSlice } from '@/calculators/finance/salary/types'
import { SnapshotFormatContext, useSnapshotCurrency } from './SnapshotFormat'
import { displayNumber } from '@/utils/numberFormat'
import { cn } from '@/utils/cn'

interface BracketLadderProps {
  title: string
  taxableIncome: number
  slices: BracketSlice[]
  kind?: 'progressive' | 'flat' | 'none'
  emptyLabel?: string
}

function formatBound(value: number, locale: string): string {
  if (!Number.isFinite(value) || value === Infinity) return '∞'
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(value)
}

function rateLabel(rate: number, locale: string): string {
  return `${displayNumber(rate * 100, locale, rate * 100 >= 10 ? 1 : 2)}%`
}

export function BracketLadder({
  title,
  taxableIncome,
  slices,
  kind = 'progressive',
  emptyLabel = 'No income tax in this jurisdiction.',
}: BracketLadderProps) {
  const p = useContext(SnapshotFormatContext)
  const locale = p?.locale ?? 'en-US'
  const money = useSnapshotCurrency()

  if (kind === 'none' || slices.length === 0) {
    return (
      <section className="space-y-2 py-4 border-b border-border/70" aria-label={title}>
        <h3 className="font-semibold text-sm text-text-primary">{title}</h3>
        <p className="text-sm text-text-secondary">{emptyLabel}</p>
      </section>
    )
  }

  if (kind === 'flat' && slices.length === 1) {
    const slice = slices[0]
    return (
      <section className="space-y-2 py-4 border-b border-border/70" aria-label={title}>
        <h3 className="font-semibold text-sm text-text-primary">{title}</h3>
        <p className="text-sm text-text-secondary">
          Flat rate {rateLabel(slice.rate, locale)} on taxable income {money(taxableIncome)}.
        </p>
      </section>
    )
  }

  const finiteCaps = slices
    .map((s) => s.upper)
    .filter((u) => Number.isFinite(u) && u !== Infinity) as number[]
  const lastFilled = [...slices].reverse().find((s) => s.taxableInBracket > 0)
  const scaleMax = Math.max(
    taxableIncome,
    lastFilled && Number.isFinite(lastFilled.upper) ? lastFilled.upper : 0,
    finiteCaps[finiteCaps.length - 1] ?? taxableIncome,
    1,
  )
  const markerPct = Math.min(100, Math.max(0, (taxableIncome / scaleMax) * 100))
  const current = slices.find((s) => taxableIncome >= s.lower && taxableIncome < s.upper) ?? lastFilled

  return (
    <section className="space-y-3 py-4 border-b border-border/70" aria-label={title}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="font-semibold text-sm text-text-primary">{title}</h3>
        <p className="text-xs text-text-secondary">
          Taxable {money(taxableIncome)}
          {current ? ` · ${rateLabel(current.rate, locale)} bracket` : ''}
        </p>
      </div>

      <div className="relative pt-5 pb-1">
        <div
          className="pointer-events-none absolute top-0 z-10 flex -translate-x-1/2 flex-col items-center"
          style={{ left: `${markerPct}%` }}
        >
          <span className="whitespace-nowrap rounded-md bg-text-primary px-1.5 py-0.5 text-[10px] font-medium text-white">
            You are here
          </span>
          <span className="mt-0.5 h-2 w-px bg-text-primary" aria-hidden="true" />
        </div>

        <div className="flex h-10 overflow-hidden rounded-lg border border-border bg-surface-lighter" role="img" aria-label={`${title} bracket position`}>
          {slices.map((slice, index) => {
            const spanEnd = Number.isFinite(slice.upper) ? Math.min(slice.upper, scaleMax) : scaleMax
            const widthPct = Math.max(0, ((spanEnd - slice.lower) / scaleMax) * 100)
            if (widthPct <= 0) return null
            const filled = Math.min(slice.taxableInBracket, spanEnd - slice.lower)
            const fillPct = spanEnd > slice.lower ? (filled / (spanEnd - slice.lower)) * 100 : 0
            const isCurrent = current === slice
            return (
              <div
                key={`${slice.lower}-${slice.rate}`}
                className={cn('relative min-w-0 border-r border-white/70 last:border-r-0', isCurrent && 'ring-2 ring-inset ring-primary/50')}
                style={{ width: `${widthPct}%`, background: `color-mix(in srgb, var(--color-primary) ${12 + index * 10}%, white)` }}
                title={`${rateLabel(slice.rate, locale)} · ${formatBound(slice.lower, locale)}–${formatBound(slice.upper, locale)}`}
              >
                <div
                  className="absolute inset-y-0 left-0 bg-primary/55"
                  style={{ width: `${fillPct}%` }}
                  aria-hidden="true"
                />
                <span className="relative z-[1] flex h-full items-center justify-center px-0.5 text-[10px] font-semibold text-text-primary">
                  {widthPct >= 8 ? rateLabel(slice.rate, locale) : ''}
                </span>
              </div>
            )
          })}
        </div>
      </div>

      <ul className="grid gap-1.5 text-xs text-text-secondary sm:grid-cols-2">
        {slices.map((slice) => {
          const isCurrent = current === slice
          return (
            <li
              key={`legend-${slice.lower}-${slice.rate}`}
              className={cn('flex justify-between gap-3', isCurrent && 'font-medium text-text-primary')}
            >
              <span>
                {formatBound(slice.lower, locale)}–{formatBound(slice.upper, locale)} · {rateLabel(slice.rate, locale)}
                {isCurrent ? ' · current' : ''}
              </span>
              <span className="tabular-nums whitespace-nowrap">
                {slice.taxableInBracket > 0 ? money(slice.taxableInBracket) : '—'}
              </span>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
