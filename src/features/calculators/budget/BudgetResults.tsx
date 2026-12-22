import { useState } from 'react'
import { CalendarDays, PiggyBank, Scale, Wallet } from 'lucide-react'
import { buildBudgetCharts, buildBudgetTable } from '@/calculators/finance/budget/calculate'
import { mortgageCandidate } from './edit'
import type { BudgetInput, BudgetResult, InsightTone, InvestmentProjection, SplitShare } from '@/calculators/finance/budget/types'
import type { ChartData, TableData } from '@/calculators/types'
import { ChartPanel } from '@/components/calculator/ChartPanel'
import { DataTable } from '@/components/calculator/DataTable'
import { Assumptions, HeroResult, KeyMetrics, Note, Panel, ResultViews } from '@/components/calculator/sections'
import { useSnapshotCurrency } from '@/components/calculator/SnapshotFormat'
import { MetricRow } from '@/components/ui/ResultBlock'
import { FormattedAmount } from '@/components/ui/FormattedAmount'
import { cn } from '@/utils/cn'

type View = 'cashflow' | 'income' | 'home' | 'investments' | 'plan'

export interface BudgetActions {
  makeGross: (incomeId: string) => void
  addLoan: (expenseId: string) => void
  focus: (elementId: string) => void
  importMortgage: (expenseId: string) => void
}

const TONE: Record<InsightTone, string> = {
  good: 'border-l-4 border-green-600',
  info: 'border-l-4 border-primary',
  warn: 'border-l-4 border-amber-600',
}

const UNIT: Record<BudgetResult['display']['period'], string> = { monthly: 'month', yearly: 'year', weekly: 'week', paycheck: 'paycheck' }

const pct = (value: number | null | undefined, digits = 0) => (value == null || !Number.isFinite(value) ? '—' : `${value.toFixed(digits)}%`)

function Amount({ value }: { value: number }) {
  const money = useSnapshotCurrency()
  return <FormattedAmount value={money(value)} />
}

function formatMonths(months: number): string {
  const years = Math.floor(months / 12)
  const rest = months % 12
  const parts = []
  if (years > 0) parts.push(`${years} year${years === 1 ? '' : 's'}`)
  if (rest > 0) parts.push(`${rest} month${rest === 1 ? '' : 's'}`)
  return parts.join(' ') || 'Less than a month'
}

function SplitRow({ label, share, hint }: { label: string; share: SplitShare; hint?: string }) {
  const money = useSnapshotCurrency()
  const over = share.percent - share.target
  return (
    <div className="py-2.5 border-b border-border/60 last:border-0">
      <div className="flex items-baseline justify-between gap-3">
        <span className="text-sm text-text-primary font-medium">{label}</span>
        <span className="text-sm tabular-nums text-text-primary">{pct(share.percent)}{share.target > 0 ? <span className="text-text-muted"> of {pct(share.target)} target</span> : null}</span>
      </div>
      <div className="mt-1.5 h-2 rounded-full bg-surface-lighter overflow-hidden" aria-hidden="true">
        <div className="h-full bg-primary" style={{ width: `${Math.min(100, Math.max(0, share.percent))}%` }} />
      </div>
      <p className="text-xs text-text-muted mt-1">
        {money(share.amount)} a year{share.target > 0 && Math.abs(over) >= 1 ? ` · ${Math.abs(Math.round(over))} points ${over > 0 ? 'above' : 'below'} target` : ''}
        {hint ? ` · ${hint}` : ''}
      </p>
    </div>
  )
}

function InvestmentView({ projection: p, chart }: { projection: InvestmentProjection; chart: (prefix: string) => ChartData | undefined }) {
  const money = useSnapshotCurrency()
  const timeline = chart('Investments and mortgage over time')
  const yearly = chart('Return earned each year')
  const table: TableData = {
    title: `Investment projection by year${p.adjustedForInflation ? " (today's money)" : ''}`,
    columns: [
      { key: 'year', label: 'Years from now', align: 'left', format: 'number' },
      { key: 'calendarYear', label: 'Year', align: 'left', format: 'text' },
      { key: 'value', label: `At ${p.returnRate}%`, align: 'right', format: 'currency' },
      { key: 'low', label: `At ${p.lowReturn}%`, align: 'right', format: 'currency' },
      { key: 'high', label: `At ${p.highReturn}%`, align: 'right', format: 'currency' },
      { key: 'contributed', label: 'Put in so far', align: 'right', format: 'currency' },
      { key: 'earned', label: 'Return earned that year', align: 'right', format: 'currency' },
      ...(p.timeline.some((row) => row.mortgageBalance != null) ? [{ key: 'mortgage', label: 'Mortgage balance', align: 'right' as const, format: 'currency' as const }] : []),
    ],
    rows: p.timeline.map((row) => ({
      year: row.year,
      calendarYear: String(row.calendarYear),
      value: row.realBalance,
      low: row.low,
      high: row.high,
      contributed: row.contributed,
      earned: row.earned,
      mortgage: row.mortgageBalance ?? 0,
    })),
  }
  return (
    <div className="calc-view-content">
      <Panel title={`In ${p.years} years`} aside={p.adjustedForInflation ? "Today's money" : 'Future money'}>
        <MetricRow label={p.adjustedForInflation ? "Projected value in today's money" : 'Projected value'} value={money(p.endingRealBalance)} />
        {p.adjustedForInflation && <MetricRow label="Projected value in future money" value={money(p.endingBalance)} />}
        <MetricRow label={`Range at ${p.lowReturn}% to ${p.highReturn}%`} value={`${money(p.endingLow)} to ${money(p.endingHigh)}`} />
        <MetricRow label="Amount invested today" value={money(p.startingAmount)} />
        <MetricRow label="Added each month" value={money(p.monthlyContribution)} />
        <MetricRow label="Contributions over the period" value={money(p.totalContributions)} />
        <MetricRow label="Return earned over the period" value={money(p.totalReturn)} />
        {p.adjustedForInflation && <MetricRow label={`Return after ${p.inflationRate}% inflation`} value={pct(p.realReturn, 2)} />}
      </Panel>
      {p.payoff && (
        <Panel title="Mortgage payoff">
          <MetricRow label="Paid off" value={p.payoff.date ?? '—'} />
          <MetricRow label="Time from now" value={formatMonths(p.payoff.month)} />
          {p.payoff.investmentAtPayoff != null && <MetricRow label="Investments at payoff" value={money(p.payoff.investmentAtPayoff)} />}
          <Note>After the payoff, the money that went to the mortgage payment could be invested. The projection keeps contributions as they are.</Note>
        </Panel>
      )}
      {timeline && <ChartPanel data={timeline} />}
      {yearly && <ChartPanel data={yearly} />}
      <DataTable table={table} scrollable />
      <Note>
        Returns are assumed to be steady. For other contribution schedules, open the{' '}
        <a href="#/calculators/investment" className="text-primary underline">Investment calculator</a>.
      </Note>
    </div>
  )
}

export function BudgetResults({ result: r, input, actions }: { result: BudgetResult; input: BudgetInput; actions: BudgetActions }) {
  const [view, setView] = useState<View>('cashflow')
  const money = useSnapshotCurrency()
  const per = (annual: number) => annual / r.display.perYear
  const unit = UNIT[r.display.period]
  const charts = buildBudgetCharts(r)
  const chart = (prefix: string) => charts.find((item) => item.title?.startsWith(prefix))
  const spending = r.totals.expenseLines + r.totals.extraPrincipal
  const m = r.mortgage

  const views: { value: View; label: string }[] = [
    { value: 'cashflow', label: 'Cash flow' },
    ...(r.income.anyGross ? [{ value: 'income' as const, label: 'Income and taxes' }] : []),
    ...(m ? [{ value: 'home' as const, label: 'Home and equity' }] : []),
    ...(r.investment ? [{ value: 'investments' as const, label: 'Investments' }] : []),
    { value: 'plan', label: 'Plan' },
  ]
  const active = views.some((item) => item.value === view) ? view : 'cashflow'

  const hasTakeHomeIncome = !r.income.anyGross && input.incomes.some((income) => income.basis === 'takehome' && income.amount > 0)
  const candidate = mortgageCandidate(input)
  const loanLine = input.expenses.find((expense) => expense.loan)
  const prompts: { id: string; text: string; action: string; run: () => void }[] = []
  if (hasTakeHomeIncome) {
    const first = input.incomes.find((income) => income.basis === 'takehome' && income.amount > 0)!
    prompts.push({
      id: 'gross',
      text: 'Know your pay before tax? Enter it instead to see taxes, payroll and retirement contributions.',
      action: 'Estimate take-home from gross pay',
      run: () => actions.makeGross(first.id),
    })
  }
  if (candidate) {
    prompts.push({
      id: 'loan',
      text: `Add the balance and rate of “${candidate.label.trim() || 'your mortgage'}” to see interest, principal and equity.`,
      action: 'Add mortgage details',
      run: () => actions.addLoan(candidate.id),
    })
    prompts.push({
      id: 'loan-import',
      text: 'Already saved a mortgage, amortization or loan calculation? Copy it into this budget.',
      action: 'Import from saved mortgage',
      run: () => actions.importMortgage(candidate.id),
    })
  } else if (m && loanLine && m.homeValue == null) {
    prompts.push({
      id: 'home-value',
      text: 'Add your home value to see how much equity you are building.',
      action: 'Add home value',
      run: () => actions.focus(`loan-${loanLine.id}-home-value`),
    })
  }

  const linesTable = buildBudgetTable(r)
  const incomeTable: TableData = {
    title: `Income (${r.display.label})`,
    columns: [
      { key: 'label', label: 'Income', align: 'left', format: 'text' },
      { key: 'gross', label: 'Before tax', align: 'right', format: 'currency' },
      { key: 'tax', label: 'Income tax', align: 'right', format: 'currency' },
      { key: 'payroll', label: 'Payroll', align: 'right', format: 'currency' },
      { key: 'retirement', label: 'Retirement', align: 'right', format: 'currency' },
      { key: 'takeHome', label: 'Take-home', align: 'right', format: 'currency' },
    ],
    rows: r.income.lines.map((line) => ({
      label: line.label.trim() || 'Income',
      gross: line.annualGross == null ? 0 : per(line.annualGross),
      tax: per(line.incomeTax),
      payroll: per(line.payrollTax),
      retirement: per(line.retirement),
      takeHome: per(line.takeHome),
    })),
  }

  const savedPerPeriod = per(r.totals.savingLines + r.income.preTaxRetirement + r.totals.extraPrincipal)

  return (
    <div className="calc-results">
      <HeroResult
        eyebrow={r.shortfall ? 'OVER BUDGET' : 'LEFT OVER'}
        eyebrowRight={r.display.label}
        title={r.shortfall ? `Short each ${unit}` : `Left over each ${unit}`}
        amount={<Amount value={Math.abs(per(r.leftover))} />}
        caption={
          <p className="calc-hero-caption">
            Take-home <Amount value={per(r.income.takeHome)} /> · Spending and saving <Amount value={per(spending)} />
          </p>
        }
      />

      <KeyMetrics
        items={[
          { icon: <Wallet aria-hidden="true" />, label: 'Take-home income', value: <Amount value={per(r.income.takeHome)} />, note: r.income.anyGross ? 'Estimated from pay before tax' : 'As you entered it' },
          { icon: <Scale aria-hidden="true" />, label: 'Needs and wants', value: <Amount value={per(r.totals.needs + r.totals.wants + r.income.benefits)} />, note: `${pct(r.split.needs.percent)} needs · ${pct(r.split.wants.percent)} wants` },
          { icon: <PiggyBank aria-hidden="true" />, label: 'Savings rate', value: pct(r.savingsRate == null ? null : r.savingsRate * 100), note: 'Of pay after tax, not spent' },
          m
            ? { icon: <CalendarDays aria-hidden="true" />, label: 'Equity gained this year', value: <Amount value={r.netWorthGrowth.principal} />, note: `${pct(m.principalShareNow * 100)} of the payment is principal` }
            : { icon: <CalendarDays aria-hidden="true" />, label: `Saved or invested ${r.display.label}`, value: <Amount value={savedPerPeriod} />, note: 'Savings, retirement and extra principal' },
        ]}
      />

      {r.warnings.length > 0 && (
        <ul className="space-y-1 text-sm text-amber-800" aria-label="Warnings">
          {r.warnings.map((warning) => <li key={warning}>{warning}</li>)}
        </ul>
      )}

      {r.insights.length > 0 && (
        <Panel title="Worth a look">
          <ul className="space-y-3">
            {r.insights.map((insight) => (
              <li key={insight.id} className={cn('pl-3', TONE[insight.tone])}>
                <p className="text-sm font-semibold text-text-primary">{insight.title}</p>
                <p className="text-sm text-text-secondary">{insight.detail}</p>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      {prompts.length > 0 && (
        <Panel title="Make it more precise">
          <ul className="space-y-3">
            {prompts.map((prompt) => (
              <li key={prompt.id} className="flex flex-wrap items-center justify-between gap-3">
                <span className="text-sm text-text-secondary min-w-0 flex-1 basis-60">{prompt.text}</span>
                <button type="button" className="min-h-11 px-4 rounded-full border border-border text-sm text-primary hover:border-primary" onClick={prompt.run}>
                  {prompt.action}
                </button>
              </li>
            ))}
          </ul>
        </Panel>
      )}

      <ResultViews label="Budget result views" value={active} onChange={setView} views={views}>
        {active === 'cashflow' && (
          <div className="calc-view-content">
            {chart('Where your money goes') && <ChartPanel data={chart('Where your money goes')!} />}
            {chart('Spending by category') && <ChartPanel data={chart('Spending by category')!} />}
            {linesTable.rows.length > 0 && <DataTable table={linesTable} />}
          </div>
        )}

        {active === 'income' && (
          <div className="calc-view-content">
            <Panel title="From pay before tax to take-home">
              {r.income.gross != null && <MetricRow label="Pay before tax" value={money(per(r.income.gross))} />}
              <MetricRow label="Federal income tax" value={money(per(r.income.federalTax))} />
              <MetricRow label="State or provincial tax" value={money(per(r.income.regionalTax))} />
              {r.income.payrollLabels.map((item) => (
                <MetricRow key={item.label} label={item.label} value={money(per(item.amount))} />
              ))}
              {r.income.preTaxRetirement > 0 && <MetricRow label="Pre-tax retirement" value={money(per(r.income.preTaxRetirement))} />}
              {r.income.benefits > 0 && <MetricRow label="Benefit premiums" value={money(per(r.income.benefits))} />}
              <MetricRow label="Take-home" value={money(per(r.income.takeHome))} />
              {r.income.effectiveRate != null && <MetricRow label="Taxes and payroll as a share of pay" value={pct(r.income.effectiveRate * 100, 1)} />}
              {r.income.marginalRate != null && <MetricRow label="Tax on your next dollar" value={pct(r.income.marginalRate * 100, 1)} />}
              {r.income.employerMatch > 0 && <MetricRow label="Employer match, not in take-home" value={money(per(r.income.employerMatch))} />}
            </Panel>
            {chart('Where gross pay goes') && <ChartPanel data={chart('Where gross pay goes')!} />}
            {r.income.lines.length > 1 && <DataTable table={incomeTable} />}
            <Note>
              Estimates use 2026 brackets and employee payroll contributions. For a closer look at one paycheck, open the{' '}
              <a href="#/calculators/salary" className="text-primary underline">Salary calculator</a>.
            </Note>
          </div>
        )}

        {active === 'home' && m && (
          <div className="calc-view-content">
            <Panel title="This month’s mortgage payment">
              <MetricRow label="Total payment" value={money(m.monthlyPayment)} />
              <MetricRow label="Principal, builds equity" value={money(m.thisMonthPrincipal)} />
              <MetricRow label="Interest" value={money(m.thisMonthInterest)} />
              {m.escrow > 0 && <MetricRow label="Property tax and insurance" value={money(m.escrow)} />}
              <MetricRow label="Share of the loan payment that is principal" value={pct(m.principalShareNow * 100, 1)} />
              {m.principalShareIn5Years != null && <MetricRow label="Same share in five years" value={pct(m.principalShareIn5Years * 100, 1)} />}
            </Panel>
            <Panel title="The loan from here">
              <MetricRow label="Balance owed" value={money(m.balance)} />
              <MetricRow label="Paid off" value={m.payoffDate ?? '—'} />
              <MetricRow label="Time left" value={formatMonths(m.remainingMonths)} />
              <MetricRow label="Interest still to pay" value={money(m.interestRemaining)} />
              {m.extraMonthly > 0 && <MetricRow label="Interest saved by extra principal" value={money(m.interestSaved)} />}
              {m.extraMonthly > 0 && <MetricRow label="Paid off sooner by" value={formatMonths(m.monthsSaved)} />}
            </Panel>
            {m.homeValue != null ? (
              <Panel title="Equity you are building">
                <MetricRow label="Home value today" value={money(m.homeValue)} />
                <MetricRow label="Equity today" value={money(m.equityNow ?? 0)} />
                <MetricRow label="Equity in 5 years" value={money(m.equityIn5Years ?? 0)} />
                <MetricRow label="Equity in 10 years" value={money(m.equityIn10Years ?? 0)} />
                <Note>Equity is the home value less the loan balance. It depends on the yearly price change you chose and ignores selling costs.</Note>
              </Panel>
            ) : (
              <Note>Add your home value in the mortgage details to see equity.</Note>
            )}
            {chart('This month') && <ChartPanel data={chart('This month')!} />}
            {chart('Principal vs interest') && <ChartPanel data={chart('Principal vs interest')!} />}
            {(chart('Loan balance') ?? chart('Remaining loan balance')) && <ChartPanel data={(chart('Loan balance') ?? chart('Remaining loan balance'))!} />}
            <Note>
              For rate comparisons and payoff plans, open the <a href="#/calculators/mortgage" className="text-primary underline">Mortgage calculator</a>.
            </Note>
          </div>
        )}

        {active === 'investments' && r.investment && <InvestmentView projection={r.investment} chart={chart} />}

        {active === 'plan' && (
          <div className="calc-view-content">
            <Panel title="Needs, wants and saving" aside="Share of pay after tax">
              <SplitRow label="Needs" share={r.split.needs} />
              <SplitRow label="Wants" share={r.split.wants} />
              <SplitRow label="Saving and investing" share={r.split.savings} hint={r.income.preTaxRetirement > 0 ? 'includes retirement from pay' : undefined} />
              {r.split.unassigned.amount > 0 && <SplitRow label="Not assigned" share={r.split.unassigned} />}
              <Note>Change the targets in Plan options. 50 / 30 / 20 is a starting point, not a rule.</Note>
            </Panel>
            {chart('Needs, wants and saving') && <ChartPanel data={chart('Needs, wants and saving')!} />}
            <Panel title="Your safety net">
              <MetricRow label="Essential spending each month" value={money(r.emergency.needsMonthly)} />
              <MetricRow label="3 to 6 months of needs" value={`${money(r.emergency.targetLow)} to ${money(r.emergency.targetHigh)}`} />
              <MetricRow label="Your emergency fund covers" value={r.emergency.runwayMonths == null ? 'Not entered' : `${r.emergency.runwayMonths.toFixed(1)} months`} />
            </Panel>
            {r.nonMonthly.count > 0 && (
              <Panel title="Bills that are not monthly">
                <MetricRow label="Number of bills" value={String(r.nonMonthly.count)} />
                <MetricRow label="Yearly total" value={money(r.nonMonthly.annual)} />
                <MetricRow label="Set aside each month" value={money(r.nonMonthly.monthlySetAside)} />
              </Panel>
            )}
            <Panel title="How your net worth grows in a year" aside="Before investment returns">
              <MetricRow label="Saved and invested" value={money(r.netWorthGrowth.savings)} />
              <MetricRow label="Retirement from pay" value={money(r.netWorthGrowth.retirement)} />
              {r.netWorthGrowth.match > 0 && <MetricRow label="Employer match" value={money(r.netWorthGrowth.match)} />}
              {r.mortgage && <MetricRow label="Mortgage principal repaid" value={money(r.netWorthGrowth.principal)} />}
              <MetricRow label="Total" value={money(r.netWorthGrowth.total)} />
              {r.leftover > 0 && <Note>Money left over is not counted until you give it a job.</Note>}
            </Panel>
          </div>
        )}
      </ResultViews>

      <Assumptions
        items={[
          'Each amount is turned into a yearly total using how often it is paid, then shown for the period you choose.',
          'The savings rate is the share of pay after tax that is not spent on needs or wants, including retirement and unspent money.',
          ...(r.income.anyGross ? ['Take-home pay from pay before tax is a 2026 estimate, not a tax return. Credits, other income and local taxes are not modeled.'] : []),
          ...(m ? ['Mortgage figures assume the rate stays the same and the payment does not change.'] : []),
          ...(r.investment ? [`Investments assume a steady ${r.investment.returnRate}% yearly return, compounded monthly. ${r.investment.adjustedForInflation ? `Future values are shown in today's money at ${r.investment.inflationRate}% inflation.` : 'Future values are not adjusted for inflation.'} Taxes and fees are not included.`] : []),
        ]}
      />
    </div>
  )
}
