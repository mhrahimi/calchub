import { currencySymbol } from '@/utils/currency'
import { TrendingUp, Users } from 'lucide-react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { CalcSection, HeroResult, KeyMetrics, Note } from '@/components/calculator/sections'
import { Input } from '@/components/ui/Input'
import { useCalculatorPage } from './useCalculatorPage'
import {
  calculateCreWaterfall,
  explainCreWaterfall,
  buildCreWaterfallCharts,
  buildCreWaterfallTable,
} from '@/calculators/finance/creWaterfall/calculate'
import { validateCreWaterfall } from '@/calculators/finance/creWaterfall/validation'
import type { CreWaterfallInput } from '@/calculators/finance/creWaterfall/types'

const defaultInput: CreWaterfallInput = {
  lpContribution: 9_000_000,
  gpContribution: 1_000_000,
  totalDistribution: 15_000_000,
  preferredReturnPercent: 8,
  catchUpPercent: 20,
  lpPromotePercent: 80,
}

export default function CreWaterfallPage() {
  const { form, set, errors, handleCalculate, layoutProps } = useCalculatorPage({
    calculatorId: 'cre-waterfall',
    defaultInput,
    validate: validateCreWaterfall,
    calculate: calculateCreWaterfall,
    explain: explainCreWaterfall,
    buildCharts: buildCreWaterfallCharts,
    buildTable: buildCreWaterfallTable,
    live: true,
    csvFilename: 'cre-waterfall.csv',
    getShareText: (r, _input, _formatResultCurrency) => `LP MOIC: ${r.lpMoic.toFixed(2)}x, GP MOIC: ${r.gpMoic.toFixed(2)}x`,
    renderResults: (r, _input, formatResultCurrency) => (
      <div className="calc-results">
        <HeroResult eyebrow="LP DISTRIBUTIONS" title="LP distributions" amount={formatResultCurrency(r.lpTotal)} caption={<p className="calc-hero-caption">GP distributions {formatResultCurrency(r.gpTotal)}.</p>} />
        <KeyMetrics items={[
          { icon: <Users aria-hidden="true" />, label: 'LP multiple (MOIC)', value: `${r.lpMoic.toFixed(2)}x`, note: r.lpIrr !== null ? `${(r.lpIrr * 100).toFixed(2)}% one-year return` : undefined },
          { icon: <TrendingUp aria-hidden="true" />, label: 'GP multiple (MOIC)', value: `${r.gpMoic.toFixed(2)}x`, note: r.gpIrr !== null ? `${(r.gpIrr * 100).toFixed(2)}% one-year return` : undefined },
        ]} />
      </div>
    ),
  })

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          <CalcSection index={1} title="Capital">
            <Input label="LP contribution" prefix={currencySymbol()} grouped value={form.lpContribution} onValueChange={(n) => set('lpContribution', n)} error={errors.lpContribution} />
            <Input label="GP contribution" prefix={currencySymbol()} grouped value={form.gpContribution} onValueChange={(n) => set('gpContribution', n)} error={errors.gpContribution} />
            <Input label="Total distribution" prefix={currencySymbol()} grouped value={form.totalDistribution} onValueChange={(n) => set('totalDistribution', n)} error={errors.totalDistribution} />
          </CalcSection>
          <CalcSection index={2} title="Waterfall terms">
            <Input label="Preferred return (LP)" suffix="%" type="number" value={form.preferredReturnPercent} onChange={(e) => set('preferredReturnPercent', +e.target.value)} error={errors.preferredReturnPercent} />
            <Input label="GP catch-up (target profit share)" suffix="%" type="number" value={form.catchUpPercent} onChange={(e) => set('catchUpPercent', +e.target.value)} error={errors.catchUpPercent} />
            <Input label="LP share of remaining profit" suffix="%" type="number" value={form.lpPromotePercent} onChange={(e) => set('lpPromotePercent', +e.target.value)} error={errors.lpPromotePercent} />
            <Note>Your estimate updates automatically as you edit.</Note>
          </CalcSection>
        </div>
      }
    />
  )
}
