import { ArrowLeftRight, Ruler } from 'lucide-react'
import { CalculatorLayout } from '@/components/calculator/CalculatorLayout'
import { CalcSection, HeroResult, KeyMetrics, Note } from '@/components/calculator/sections'
import { Input } from '@/components/ui/Input'
import { Select } from '@/components/ui/Select'
import { useCalculatorPage } from './useCalculatorPage'
import { calculateConversion, explainConversion, buildConversionTable } from '@/calculators/general/conversion/calculate'
import { validateConversion } from '@/calculators/general/conversion/validation'
import type { ConversionInput } from '@/calculators/general/conversion/types'
import { UNIT_CATEGORIES, getUnitsByDimension, type UnitDimension } from '@/units/registry'

/** Up to 8 significant digits, grouped, without float noise or scientific notation for ordinary magnitudes. */
const amount = (value: number) => new Intl.NumberFormat('en-US', { maximumSignificantDigits: 8 }).format(value).replace(/^-/, '−')

const defaultCategory: UnitDimension = 'length'

const defaultInput: ConversionInput = {
  value: 1,
  fromUnitId: 'm',
  toUnitId: 'ft',
  category: defaultCategory,
}

export default function ConversionPage() {
  const { form, setForm, set, errors, handleCalculate, layoutProps } = useCalculatorPage({
    calculatorId: 'conversion',
    defaultInput,
    validate: validateConversion,
    calculate: calculateConversion,
    explain: explainConversion,
    buildTable: buildConversionTable,
    live: true,
    showTable: false,
    getShareText: (r) => `${r.inputValue} ${r.fromSymbol} = ${r.outputValue} ${r.toSymbol}`,
    renderResults: (r) => (
      <div className="calc-results">
        <HeroResult
          eyebrow="CONVERTED VALUE"
          title={`${r.fromSymbol} → ${r.toSymbol}`}
          amount={`${amount(r.outputValue)} ${r.toSymbol}`}
          caption={<p className="calc-hero-caption">{amount(r.inputValue)} {r.fromSymbol} =</p>}
        />
        {r.inputValue !== 0 && Number.isFinite(r.outputValue / r.inputValue) && r.outputValue !== 0 && (
          <KeyMetrics items={[
            { icon: <Ruler aria-hidden="true" />, label: `1 ${r.fromSymbol}`, value: `${amount(r.outputValue / r.inputValue)} ${r.toSymbol}` },
            { icon: <ArrowLeftRight aria-hidden="true" />, label: `1 ${r.toSymbol}`, value: `${amount(r.inputValue / r.outputValue)} ${r.fromSymbol}` },
          ]} />
        )}
      </div>
    ),
  })

  const categoryUnits = getUnitsByDimension(form.category)

  const handleCategoryChange = (category: UnitDimension) => {
    const nextUnits = getUnitsByDimension(category)
    setForm((f) => ({
      ...f,
      category,
      fromUnitId: nextUnits[0]?.id ?? f.fromUnitId,
      toUnitId: nextUnits[1]?.id ?? nextUnits[0]?.id ?? f.toUnitId,
    }))
  }

  const swapUnits = () => {
    setForm((f) => ({ ...f, fromUnitId: f.toUnitId, toUnitId: f.fromUnitId }))
  }

  const unitOptions = categoryUnits.map((u) => ({ value: u.id, label: `${u.label} (${u.symbol})` }))

  return (
    <CalculatorLayout
      {...layoutProps}
      onCalculate={() => handleCalculate(form)}
      inputs={
        <div className="calc-form">
          <CalcSection index={1} title="Convert">
            <Select
              label="Category"
              value={form.category}
              onChange={(v) => handleCategoryChange(v as UnitDimension)}
              options={UNIT_CATEGORIES.map((c) => ({ value: c.dimension, label: c.label }))}
            />
            <Input label="Value" type="number" value={form.value} onChange={(e) => set('value', +e.target.value)} error={errors.value} />
            <Select label="From unit" value={form.fromUnitId} onChange={(v) => set('fromUnitId', v)} options={unitOptions} error={errors.fromUnitId} />
            <div className="flex justify-center">
              <button
                type="button"
                onClick={swapUnits}
                className="p-2 rounded-full border border-border hover:bg-surface-lighter"
                aria-label="Swap units"
              >
                <ArrowLeftRight className="w-5 h-5 text-text-secondary" />
              </button>
            </div>
            <Select label="To unit" value={form.toUnitId} onChange={(v) => set('toUnitId', v)} options={unitOptions} error={errors.toUnitId} />
            <Note>Your estimate updates automatically as you edit.</Note>
          </CalcSection>
        </div>
      }
    />
  )
}
