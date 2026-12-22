// @vitest-environment jsdom
import { act } from 'react'
import { createRoot, type Root } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import BudgetPage from './BudgetPage'
import { DEFAULT_SETTINGS, type AppSettings } from '@/calculators/types'

let settings: AppSettings = { ...DEFAULT_SETTINGS }
vi.mock('@/app/providers', () => ({ useApp: () => ({ settings, favorites: [], toggleFavorite: () => false }) }))
vi.mock('@/persistence/history', () => ({ saveHistoryRecord: vi.fn().mockResolvedValue(null) }))
const savedRecords: unknown[] = []
vi.mock('@/persistence/saved', () => ({ saveCalculation: vi.fn().mockResolvedValue(null), getSavedCalculations: vi.fn(async () => savedRecords) }))
vi.mock('@/utils/csv', () => ({ downloadCsv: vi.fn() }))
vi.mock('@/exports/pdf', () => ({ downloadPdf: vi.fn().mockResolvedValue(undefined) }))
// Charts are browser-only SVG. Their data is covered by engine and component tests.
vi.mock('@/components/calculator/ChartPanel', () => ({
  ChartPanel: ({ data }: { data: { title: string; type: string; flows?: { links: unknown[] }; annotations?: { label: string }[] } }) => (
    <div data-chart={data.title} data-type={data.type} data-links={data.flows?.links.length} data-annotations={data.annotations?.map((item) => item.label).join(' | ')} />
  ),
}))

let root: Root
let container: HTMLDivElement

const amount = () => container.querySelector('.calc-hero-amount')?.textContent
const heroTitle = () => container.querySelector('#estimate-title')?.textContent
const group = (label: string) => {
  const found = [...container.querySelectorAll<HTMLElement>('[role="group"]')].find((node) => node.getAttribute('aria-label') === label)
  if (!found) throw new Error(`Group not found: ${label}`)
  return found
}
const field = <T extends HTMLElement>(scope: ParentNode, suffix: string) => {
  const found = scope.querySelector<T>(`[id$="${suffix}"]`)
  if (!found) throw new Error(`Field not found: ${suffix}`)
  return found
}
function button(text: string, scope: ParentNode = container) {
  const found = [...scope.querySelectorAll('button')].find((node) => node.textContent?.trim() === text)
  if (!found) throw new Error(`Button not found: ${text}`)
  return found
}
const removeButton = (name: string) => {
  const found = container.querySelector<HTMLButtonElement>(`button[aria-label="Remove ${name}"]`)
  if (!found) throw new Error(`Remove button not found: ${name}`)
  return found
}
const hasButton = (text: string) => [...container.querySelectorAll('button')].some((node) => node.textContent?.trim() === text)
async function click(element: HTMLElement) {
  await act(async () => { element.click() })
}
async function type(element: HTMLInputElement, value: string) {
  await act(async () => {
    element.focus()
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('input', { bubbles: true }))
  })
}
async function choose(element: HTMLSelectElement, value: string) {
  await act(async () => {
    Object.getOwnPropertyDescriptor(HTMLSelectElement.prototype, 'value')!.set!.call(element, value)
    element.dispatchEvent(new Event('change', { bubbles: true }))
  })
}
async function settle(ms = 300) {
  await act(async () => { await vi.advanceTimersByTimeAsync(ms) })
}
async function ready() {
  for (let attempt = 0; attempt < 40; attempt++) {
    if (amount()) return
    await settle(50)
  }
  throw new Error('Budget page did not finish mounting')
}
async function mount() {
  await act(async () => { root.render(<BudgetPage />) })
  await ready()
}
const draft = () => localStorage.getItem('calchub:budgetDraft')

beforeEach(() => {
  vi.useFakeTimers()
  vi.clearAllMocks()
  settings = { ...DEFAULT_SETTINGS }
  localStorage.clear()
  savedRecords.length = 0
  sessionStorage.clear()
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true)
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {}, removeEventListener() {} }))
  vi.stubGlobal('requestAnimationFrame', (fn: FrameRequestCallback) => setTimeout(() => fn(0), 0) as unknown as number)
  vi.stubGlobal('cancelAnimationFrame', (id: number) => clearTimeout(id))
  HTMLElement.prototype.scrollIntoView = vi.fn()
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute('open', '') }
  HTMLDialogElement.prototype.close = function () { this.removeAttribute('open') }
  container = document.createElement('div')
  document.body.append(container)
  root = createRoot(container)
})
afterEach(async () => {
  try { await act(async () => root.unmount()) } catch { /* ignore teardown races */ }
  container.remove()
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('budget planner interactions', { timeout: 20_000 }, () => {
  it('starts from an example with take-home pay and a mortgage payment only', async () => {
    await mount()
    expect(heroTitle()).toBe('Left over each month')
    expect(amount()).toContain('$759.83')
    expect(container.textContent).toContain('This is an example budget')
    expect(container.textContent).not.toContain('Tax settings')
    expect(container.querySelector('[data-chart^="Where your money goes"]')?.getAttribute('data-type')).toBe('sankey')
    expect(Number(container.querySelector('[data-chart^="Where your money goes"]')?.getAttribute('data-links'))).toBeGreaterThan(5)
    expect(hasButton('Income and taxes')).toBe(false)
    expect(hasButton('Home and equity')).toBe(false)
    expect(draft()).toBeNull()
  })

  it('updates the leftover as a spending amount changes and keeps the draft', async () => {
    await mount()
    const groceries = group('Spending 3: Groceries')
    await type(field<HTMLInputElement>(groceries, '-amount'), '200')
    await settle(500)
    expect(amount()).toContain('$608.17')
    expect(container.textContent).not.toContain('This is an example budget')
    expect(draft()).toContain('"amount":200')
  })

  it('reloads the saved draft without the example note', async () => {
    await mount()
    await type(field<HTMLInputElement>(group('Spending 3: Groceries'), '-amount'), '200')
    await settle(800)
    await act(async () => root.unmount())
    root = createRoot(container)
    await mount()
    expect(amount()).toContain('$608.17')
    expect(container.textContent).not.toContain('This is an example budget')
  })

  it('shows a shortfall and recovers', async () => {
    await mount()
    await type(field<HTMLInputElement>(group('Income 1: Paycheck'), '-amount'), '1000')
    await settle()
    expect(heroTitle()).toBe('Short each month')
    await type(field<HTMLInputElement>(group('Income 1: Paycheck'), '-amount'), '2417')
    await settle()
    expect(heroTitle()).toBe('Left over each month')
  })

  it('switches an income to pay before tax and shows taxes and take-home', async () => {
    await mount()
    expect(hasButton('Estimate take-home from gross pay')).toBe(true)
    await click(button('Estimate take-home from gross pay'))
    await settle()
    expect(container.textContent).toContain('Tax settings')
    expect(field<HTMLSelectElement>(container, 'budget-tax-country').value).toBe('US')
    const income = group('Income 1: Paycheck')
    await type(field<HTMLInputElement>(income, '-amount'), '3500')
    await settle()
    expect(hasButton('Income and taxes')).toBe(true)
    await click(button('Income and taxes'))
    expect(container.textContent).toContain('Federal income tax')
    expect(container.textContent).toContain('Take-home')
    expect(hasButton('Estimate take-home from gross pay')).toBe(false)
  })

  it('adds mortgage details, validates the payment and shows equity views', async () => {
    await mount()
    const prompt = button('Add mortgage details')
    await click(prompt)
    await settle()
    const loan = group('Mortgage details')
    expect(container.textContent).toContain('Your payment above is the full monthly amount')
    await type(field<HTMLInputElement>(loan, '-balance'), '380000')
    await type(field<HTMLInputElement>(loan, '-rate'), '6.5')
    await type(field<HTMLInputElement>(loan, '-home-value'), '500000')
    await type(field<HTMLInputElement>(loan, '-appreciation'), '3')
    await settle()
    expect(hasButton('Home and equity')).toBe(true)
    await click(button('Home and equity'))
    expect(container.textContent).toContain('Principal, builds equity')
    expect(container.textContent).toContain('Equity in 5 years')
    expect(hasButton('Add mortgage details')).toBe(false)

    const mortgage = group('Spending 1: Mortgage')
    await type(field<HTMLInputElement>(mortgage, '-amount'), '1500')
    await settle()
    expect(field<HTMLInputElement>(mortgage, '-amount').getAttribute('aria-invalid')).toBe('true')
    expect(container.textContent).toContain('the interest this month')
    expect(amount()).toBeUndefined()
    await type(field<HTMLInputElement>(mortgage, '-amount'), '2318')
    await settle()
    expect(amount()).toContain('$759.83')
  })

  it('adds and removes lines and incomes', async () => {
    await mount()
    await click(removeButton('Streaming'))
    await settle()
    expect(() => group('Spending 6: Streaming')).toThrow()
    expect(amount()).toContain('$793.83')
    await click(button('Food'))
    await settle()
    expect(group('Spending 8: Food')).toBeTruthy()
    expect(amount()).toContain('$793.83')
    await click(button('Add income'))
    await settle()
    expect(group('Income 2: Partner paycheck')).toBeTruthy()
    await click(removeButton('Partner paycheck'))
    expect(() => group('Income 2: Partner paycheck')).toThrow()
  })

  it('fills the usual period for a familiar name while the amount is empty', async () => {
    await mount()
    await click(button('Food'))
    await settle()
    const row = group('Spending 9: Food')
    await type(field<HTMLInputElement>(row, '-label'), 'Groceries')
    await settle()
    expect(field<HTMLSelectElement>(row, '-period').value).toBe('weekly')
  })

  it('starts a blank budget and asks for an income', async () => {
    await mount()
    await click(button('Start with a blank budget'))
    await settle()
    expect(amount()).toBeUndefined()
    expect(container.textContent).toContain('Enter at least one income')
    expect(container.textContent).toContain('Fix the highlighted fields to see your budget.')
    await type(field<HTMLInputElement>(group('Income 1: Paycheck'), '-amount'), '4000')
    await settle()
    expect(amount()).toContain('$4,000.00')
    await choose(field<HTMLSelectElement>(container, 'budget-display'), 'yearly')
    await settle()
    expect(heroTitle()).toBe('Left over each year')
    expect(amount()).toContain('$48,000.00')
  })

  it('lets the split target be customized', async () => {
    await mount()
    await click(button('60 / 20 / 20'))
    await settle()
    await click(button('Plan'))
    expect(container.textContent).toContain('of 60% target')
    await click(button('Custom'))
    await type(field<HTMLInputElement>(container, 'budget-target-needs'), '45')
    await settle()
    expect(container.textContent).toContain('of 45% target')
  })

  it('imports income from a saved salary calculation', async () => {
    savedRecords.push({
      id: 'sal-1', calculatorId: 'salary', name: 'Day job', settingsVersion: 1,
      createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
      inputs: { amount: 4000, fromFrequency: 'biweekly', toFrequency: 'annual', country: 'US', jurisdictionId: 'texas', filingStatus: 'single', taxYear: 2026, pretaxRetirement: 5200 },
      results: { annualGross: 104000 },
    })
    savedRecords.push({ id: 'inv-1', calculatorId: 'investment', name: 'Not income', settingsVersion: 1, createdAt: '', updatedAt: '', inputs: { returnRate: 5 }, results: {} })
    await mount()
    await click(button('Import from saved salary'))
    await settle()
    const dialog = container.querySelector('dialog[aria-labelledby="budget-import-title"]')!
    expect(dialog.hasAttribute('open')).toBe(true)
    expect(dialog.textContent).toContain('Day job')
    expect(dialog.textContent).not.toContain('Not income')
    const choice = [...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('Day job'))!
    await click(choice)
    await settle()
    const income = group('Income 2: Day job')
    expect(field<HTMLInputElement>(income, '-amount').value).toBe('4,000')
    expect(income.textContent).toContain('Imported from “Day job”')
    expect(container.textContent).toContain('Tax settings')
    expect(field<HTMLSelectElement>(container, 'budget-tax-filing').value).toBe('single')
    expect(dialog.hasAttribute('open')).toBe(false)
    expect(hasButton('Income and taxes')).toBe(true)
  })

  it('imports a saved mortgage onto the mortgage line', async () => {
    savedRecords.push({
      id: 'mort-1', calculatorId: 'mortgage', name: 'Our house', settingsVersion: 1,
      createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
      inputs: {
        country: 'US', homePrice: 500000, downPayment: 100000, downPaymentIsPercent: false, interestRate: 6, termYears: 30, termMonths: 0,
        includeTaxesAndCosts: false, propertyTax: 0, propertyTaxPeriod: 'annual', homeInsurance: 0, hoa: 0, pmi: 0, otherCosts: 0,
        includeExtraPayments: false, startYear: 2025, startMonth: 1,
      },
      results: { loanAmount: 400000, principalAndInterest: 2398.2, totalMonthlyHousing: 2398.2 },
    })
    await mount()
    await click(button('Import from saved mortgage', group('Spending 1: Mortgage')))
    await settle()
    const dialog = container.querySelector('dialog[aria-labelledby="budget-import-title"]')!
    await click([...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('Our house'))!)
    await settle()
    const mortgage = group('Spending 1: Mortgage')
    expect(field<HTMLInputElement>(mortgage, '-amount').value).toBe('2,398.2')
    expect(group('Mortgage details')).toBeTruthy()
    expect(field<HTMLInputElement>(group('Mortgage details'), '-amount').value).toBe('400,000')
    expect(mortgage.textContent).toContain('Mortgage details imported from “Our house”')
    expect(hasButton('Home and equity')).toBe(true)
  })

  it('explains where to save a calculation when there is nothing to import', async () => {
    await mount()
    await click(button('Import from saved investment'))
    await settle()
    const dialog = container.querySelector('dialog[aria-labelledby="budget-import-title"]')!
    expect(dialog.textContent).toContain('You have no saved Investment or Compound Interest calculations yet')
    expect(dialog.querySelector('a[href="#/calculators/compound-interest"]')).toBeTruthy()
    await click(button('Cancel', dialog))
    expect(dialog.hasAttribute('open')).toBe(false)
  })

  it('adds investments, imports a saved one and shows growth with the mortgage payoff', async () => {
    savedRecords.push({
      id: 'ci-1', calculatorId: 'compound-interest', name: 'Index funds', settingsVersion: 1,
      createdAt: '2026-03-01T00:00:00.000Z', updatedAt: '2026-03-01T00:00:00.000Z',
      inputs: { principal: 40000, interestRate: 7, duration: 20, durationUnit: 'years', compoundingFrequency: 'monthly', contribution: 250, contributionFrequency: 'monthly', contributionTiming: 'end', continuous: false, adjustForInflation: false, inflationRate: 2 },
      results: {},
    })
    await mount()
    expect(hasButton('Investments')).toBe(false)
    await click(button('Add investments'))
    await settle()
    await type(field<HTMLInputElement>(container, 'budget-investment-amount'), '10000')
    await settle()
    expect(hasButton('Investments')).toBe(true)
    await click(button('Investments'))
    expect(container.textContent).toContain('Added each month')
    expect(container.querySelector('[data-chart^="Investments and mortgage over time"]')).toBeTruthy()
    expect(container.querySelector('[data-chart^="Return earned each year"]')).toBeTruthy()

    await click(button('Import from saved investment'))
    await settle()
    const dialog = container.querySelector('dialog[aria-labelledby="budget-import-title"]')!
    await click([...dialog.querySelectorAll('button')].find((node) => node.textContent?.includes('Index funds'))!)
    await settle()
    // The amount field kept focus after typing. Leaving it shows the imported value.
    await act(async () => { field<HTMLInputElement>(container, 'budget-investment-amount').blur() })
    expect(field<HTMLInputElement>(container, 'budget-investment-amount').value).toBe('40,000')
    expect(field<HTMLInputElement>(container, 'budget-investment-contribution').value).toBe('250')
    expect(group('Investments').textContent).toContain('Imported from “Index funds”')
    expect(container.textContent).toContain('In 20 years')

    const toggle = [...container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]')].find((node) => node.closest('label')?.textContent?.includes('Adjust for inflation'))!
    await click(toggle)
    await settle()
    expect(field<HTMLInputElement>(container, 'budget-investment-inflation')).toBeTruthy()
    expect(container.textContent).toContain("Projected value in today's money")
    expect(container.querySelector('[data-chart="Investments and mortgage over time (today\'s money)"]')).toBeTruthy()

    await type(field<HTMLInputElement>(container, 'budget-investment-return'), '80')
    await settle()
    expect(field<HTMLInputElement>(container, 'budget-investment-return').getAttribute('aria-invalid')).toBe('true')
  })

  it('marks the mortgage payoff on the investment timeline', async () => {
    await mount()
    await click(button('Add mortgage details'))
    await settle()
    const loan = group('Mortgage details')
    await type(field<HTMLInputElement>(loan, '-balance'), '380000')
    await type(field<HTMLInputElement>(loan, '-rate'), '6.5')
    await click(button('Add investments'))
    await type(field<HTMLInputElement>(container, 'budget-investment-amount'), '20000')
    await settle()
    await click(button('Investments'))
    expect(container.querySelector('[data-chart^="Investments and mortgage over time"]')?.getAttribute('data-annotations')).toContain('Mortgage paid off')
    expect(container.textContent).toContain('Mortgage payoff')
    expect(container.textContent).toContain('Investments at payoff')
    expect(container.textContent).toContain('by the time the mortgage is paid off')
  })
})
