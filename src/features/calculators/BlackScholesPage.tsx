import { currencySymbol } from '@/utils/currency'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { CalcSection, HeroResult, Note, Toggle } from '@/components/calculator/sections'
import { Input } from '@/components/ui/Input'
import { useCalculatorPage } from './useCalculatorPage'
import {
  calculateBlackScholes,
  explainBlackScholes,
  buildBlackScholesCharts,
  buildBlackScholesTable,
} from '@/calculators/finance/blackScholes/calculate'
import { validateBlackScholes } from '@/calculators/finance/blackScholes/validation'
import type { BlackScholesInput } from '@/calculators/finance/blackScholes/types'

const defaultInput: BlackScholesInput = {
  spot: 100,
  strike: 100,
  timeYears: 1,
  riskFreeRate: 5,
  volatility: 20,
  dividendYield: 0,
  showGreeks: true,
}

export default function BlackScholesPage() {
  const { form, set, errors, handleCalculate, layoutProps } = useCalculatorPage({
    calculatorId: 'black-scholes',
    defaultInput,
    validate: validateBlackScholes,
    calculate: calculateBlackScholes,
    explain: explainBlackScholes,
    buildCharts: buildBlackScholesCharts,
    buildTable: buildBlackScholesTable,
    live: true,
    csvFilename: 'black-scholes.csv',
    getShareText: (r, _input, formatResultCurrency) => `Call: ${formatResultCurrency(r.callPrice)}, Put: ${formatResultCurrency(r.putPrice)}`,
    renderResults: (r, _input, formatResultCurrency) => (
      <div className="calc-results">
        <HeroResult
          eyebrow="OPTION VALUE"
          title="Call price"
          amount={formatResultCurrency(r.callPrice)}
          companion={(
            <div className="calc-real-value">
              <p className="calc-real-kicker" id="put-price-label">Put price</p>
              <p className="calc-real-amount" aria-labelledby="put-price-label">{formatResultCurrency(r.putPrice)}</p>
            </div>
          )}
        />
      </div>
    ),
  })

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          <CalcSection index={1} title="Contract">
            <Input label="Stock price" prefix={currencySymbol()} grouped value={form.spot} onValueChange={(n) => set('spot', n)} error={errors.spot} />
            <Input label="Strike price" prefix={currencySymbol()} grouped value={form.strike} onValueChange={(n) => set('strike', n)} error={errors.strike} />
            <Input label="Time to expiration" suffix="years" type="number" value={form.timeYears} onChange={(e) => set('timeYears', +e.target.value)} error={errors.timeYears} />
          </CalcSection>
          <CalcSection index={2} title="Market assumptions">
            <Input label="Risk-free rate" suffix="%" type="number" value={form.riskFreeRate} onChange={(e) => set('riskFreeRate', +e.target.value)} />
            <Input label="Volatility" suffix="%" type="number" value={form.volatility} onChange={(e) => set('volatility', +e.target.value)} error={errors.volatility} />
            <Input label="Dividend yield" suffix="%" type="number" value={form.dividendYield} onChange={(e) => set('dividendYield', +e.target.value)} />
            <Toggle checked={form.showGreeks} onChange={checked => set('showGreeks', checked)} label="Show Greeks" />
            <Note>Your estimate updates automatically as you edit.</Note>
          </CalcSection>
        </div>
      }
    />
  )
}
