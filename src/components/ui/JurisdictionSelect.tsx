import { useMemo } from 'react'
import { listJurisdictions } from '@/tax/registry'
import type { TaxCountry } from '@/tax/types'
import { Select } from '@/components/ui/Select'

interface JurisdictionSelectProps {
  country: TaxCountry
  value: string
  onChange: (id: string) => void
  label?: string
  error?: string
  className?: string
}

export function JurisdictionSelect({
  country,
  value,
  onChange,
  label = 'State / province',
  error,
  className,
}: JurisdictionSelectProps) {
  const options = useMemo(
    () => listJurisdictions(country).map((o) => ({ value: o.id, label: o.name })),
    [country],
  )

  return (
    <Select
      label={label}
      value={value}
      onChange={onChange}
      options={options.length ? options : [{ value: '', label: 'Select...' }]}
      error={error}
      className={className}
    />
  )
}
