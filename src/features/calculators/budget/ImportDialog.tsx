import { useEffect, useRef, useState } from 'react'
import { Download, X } from 'lucide-react'
import type { SavedCalculation } from '@/calculators/types'
import { Button } from '@/components/ui/Button'
import { getSavedCalculations } from '@/persistence/saved'
import { importCandidates, type ImportCandidate, type ImportKind } from './importSaved'

const TITLES: Record<ImportKind, string> = {
  income: 'Import income from a saved salary',
  mortgage: 'Import a mortgage from saved calculations',
  investment: 'Import an investment from saved calculations',
}

const SOURCES: Record<ImportKind, { label: string; links: { href: string; label: string }[] }> = {
  income: { label: 'Salary', links: [{ href: '#/calculators/salary', label: 'Salary calculator' }] },
  mortgage: {
    label: 'Mortgage, Amortization or Loan',
    links: [
      { href: '#/calculators/mortgage', label: 'Mortgage calculator' },
      { href: '#/calculators/amortization', label: 'Amortization calculator' },
      { href: '#/calculators/loan', label: 'Loan calculator' },
    ],
  },
  investment: {
    label: 'Investment or Compound Interest',
    links: [
      { href: '#/calculators/investment', label: 'Investment calculator' },
      { href: '#/calculators/compound-interest', label: 'Compound Interest calculator' },
    ],
  },
}

interface Props {
  kind: ImportKind | null
  onClose: () => void
  onPick: (record: SavedCalculation, kind: ImportKind) => void
}

export function ImportDialog({ kind, onClose, onPick }: Props) {
  const dialogRef = useRef<HTMLDialogElement>(null)
  const [records, setRecords] = useState<SavedCalculation[] | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const dialog = dialogRef.current
    if (!dialog) return
    if (kind && !dialog.open) dialog.showModal?.()
    if (!kind && dialog.open) dialog.close()
  }, [kind])

  useEffect(() => {
    if (!kind) return
    let active = true
    setRecords(null)
    setFailed(false)
    getSavedCalculations()
      .then((items) => {
        if (active) setRecords(items)
      })
      .catch(() => {
        if (active) {
          setFailed(true)
          setRecords([])
        }
      })
    return () => {
      active = false
    }
  }, [kind])

  const candidates: ImportCandidate[] = kind && records ? importCandidates(records, kind) : []
  const usable = candidates.filter((item) => !item.unavailable)
  const unavailable = candidates.filter((item) => item.unavailable)

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="budget-import-title"
      onCancel={(event) => {
        event.preventDefault()
        onClose()
      }}
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose()
      }}
      className="m-auto w-[min(92vw,32rem)] max-h-[calc(100vh-2rem)] rounded-2xl border border-border bg-white p-0 text-text-primary shadow-xl backdrop:bg-black/30"
    >
      {kind && (
        <div className="flex flex-col max-h-[calc(100vh-2rem)]">
          <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
            <div>
              <h2 id="budget-import-title" className="text-lg font-semibold">{TITLES[kind]}</h2>
              <p className="text-xs text-text-muted mt-1">Importing copies the numbers into your budget. Later changes to the saved calculation do not change the budget.</p>
            </div>
            <button
              type="button"
              aria-label="Close"
              onClick={onClose}
              className="inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-text-secondary hover:bg-surface-light"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="overflow-auto px-5 py-4 space-y-3">
            {records == null && <p role="status" className="text-sm text-text-secondary">Loading saved calculations…</p>}
            {failed && <p role="alert" className="text-sm text-red-600">Saved calculations could not be loaded.</p>}
            {records != null && !failed && usable.length === 0 && (
              <div className="space-y-2 text-sm text-text-secondary">
                <p>You have no saved {SOURCES[kind].label} calculations yet. Save one from:</p>
                <ul className="space-y-1">
                  {SOURCES[kind].links.map((link) => (
                    <li key={link.href}>
                      <a href={link.href} className="text-primary underline" onClick={onClose}>{link.label}</a>
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {usable.length > 0 && (
              <ul className="space-y-2" aria-label="Saved calculations">
                {usable.map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      className="w-full min-h-11 rounded-xl border border-border px-3 py-2 text-left hover:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
                      onClick={() => {
                        const record = records?.find((entry) => entry.id === item.id)
                        if (record) onPick(record, kind)
                      }}
                    >
                      <span className="flex items-center justify-between gap-3">
                        <span className="min-w-0">
                          <span className="block text-sm font-medium text-text-primary truncate">{item.name}</span>
                          <span className="block text-xs text-text-muted">
                            {item.calculatorName} · {item.summary}
                            {item.savedAt ? ` · ${new Date(item.savedAt).toLocaleDateString()}` : ''}
                          </span>
                        </span>
                        <Download className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {unavailable.length > 0 && (
              <div className="text-xs text-text-muted">
                <p>Unavailable:</p>
                <ul>
                  {unavailable.map((item) => (
                    <li key={item.id}>{item.name}: {item.unavailable}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
          <div className="flex justify-end border-t border-border px-5 py-3">
            <Button type="button" variant="secondary" size="sm" onClick={onClose}>Cancel</Button>
          </div>
        </div>
      )}
    </dialog>
  )
}
