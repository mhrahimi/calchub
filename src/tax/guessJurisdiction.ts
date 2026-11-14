import { listJurisdictions } from './registry'
import type { TaxCountry } from './types'

/** Best-effort timezone → configured jurisdiction. Only returns IDs present in the tax registry. */
const TIMEZONE_TO_JURISDICTION: Record<string, { country: TaxCountry; id: string }> = {
  'America/Vancouver': { country: 'CA', id: 'britishColumbia' },
  'America/Edmonton': { country: 'CA', id: 'alberta' },
  'America/Calgary': { country: 'CA', id: 'alberta' },
  'America/Winnipeg': { country: 'CA', id: 'manitoba' },
  'America/Regina': { country: 'CA', id: 'saskatchewan' },
  'America/Toronto': { country: 'CA', id: 'ontario' },
  'America/Montreal': { country: 'CA', id: 'quebec' },
  'America/Halifax': { country: 'CA', id: 'ontario' },
  'America/St_Johns': { country: 'CA', id: 'ontario' },
  'America/Los_Angeles': { country: 'US', id: 'california' },
  'America/New_York': { country: 'US', id: 'newYork' },
  'America/Chicago': { country: 'US', id: 'illinois' },
  'America/Detroit': { country: 'US', id: 'illinois' },
  'America/Denver': { country: 'US', id: 'texas' },
  'America/Phoenix': { country: 'US', id: 'texas' },
  'America/Anchorage': { country: 'US', id: 'washington' },
  'America/Honolulu': { country: 'US', id: 'california' },
  'America/Boston': { country: 'US', id: 'massachusetts' },
  'America/Philadelphia': { country: 'US', id: 'pennsylvania' },
  'America/Newark': { country: 'US', id: 'newJersey' },
  'America/Miami': { country: 'US', id: 'florida' },
  'America/Seattle': { country: 'US', id: 'washington' },
  'America/Dallas': { country: 'US', id: 'texas' },
  'America/Houston': { country: 'US', id: 'texas' },
  'America/Austin': { country: 'US', id: 'texas' },
  'America/San_Francisco': { country: 'US', id: 'california' },
}

const FALLBACK: Record<TaxCountry, string> = {
  US: 'texas',
  CA: 'ontario',
}

export function defaultJurisdictionId(country: TaxCountry, timeZone?: string): string {
  const configured = new Set(listJurisdictions(country).map((j) => j.id))
  const tz =
    timeZone ??
    (typeof Intl !== 'undefined' ? Intl.DateTimeFormat().resolvedOptions().timeZone : undefined)
  if (tz) {
    const guess = TIMEZONE_TO_JURISDICTION[tz]
    if (guess && guess.country === country && configured.has(guess.id)) return guess.id
  }
  return FALLBACK[country]
}
