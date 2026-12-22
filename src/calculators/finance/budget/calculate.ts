import type { CalculationExplanation, ChartData, TableData } from '@/calculators/types'
import { formatCurrency } from '@/utils/currency'
import { BUDGET_CATEGORIES, KIND_LABELS, categoryMeta } from './categories'
import { buildFlows } from './flows'
import { computeHouseholdIncome, round2 } from './income'
import { projectInvestments } from './investments'
import { mortgageSnapshot } from './mortgage'
import { annualAmount, isNonMonthly, monthlyAmount, paycheckPeriod, periodLabel, perYear, resolveDisplay } from './periods'
import type {
  BudgetInput,
  BudgetInsight,
  BudgetLineResult,
  BudgetResult,
  MortgageSnapshot,
  SplitShare,
} from './types'

const MONEY_EPSILON = 0.005

function share(amount: number, base: number, target: number): SplitShare {
  return { amount: round2(amount), percent: base > 0 ? (amount / base) * 100 : 0, target }
}

function sum(values: number[]) {
  return values.reduce((total, value) => total + value, 0)
}

export function calculateBudget(input: BudgetInput): BudgetResult {
  const warnings: string[] = []
  const household = computeHouseholdIncome(input.incomes, input.tax)
  const incomeLines = household.lines
  const anyGross = incomeLines.some((line) => line.basis === 'gross')
  const allGross = incomeLines.length > 0 && incomeLines.every((line) => line.basis === 'gross')
  const takeHome = round2(sum(incomeLines.map((line) => line.takeHome)))
  const retirement = round2(sum(incomeLines.map((line) => line.retirement)))
  const employerMatch = round2(sum(incomeLines.map((line) => line.match)))
  const benefits = round2(sum(incomeLines.map((line) => line.benefits)))
  const taxes = round2(sum(incomeLines.map((line) => line.incomeTax + line.payrollTax)))
  const gross = allGross ? round2(sum(incomeLines.map((line) => line.annualGross ?? 0))) : null

  const lines: BudgetLineResult[] = input.expenses.map((expense) => ({
    id: expense.id,
    label: expense.label,
    category: expense.category,
    kind: expense.kind,
    entered: expense.amount,
    period: expense.period,
    annual: round2(annualAmount(expense.amount, expense.period)),
    monthly: round2(monthlyAmount(expense.amount, expense.period)),
    isLoan: Boolean(expense.loan),
  }))

  const loanExpense = input.expenses.find((expense) => expense.loan)
  let mortgage: MortgageSnapshot | null = null
  if (loanExpense?.loan) {
    mortgage = mortgageSnapshot(loanExpense.loan, monthlyAmount(loanExpense.amount, loanExpense.period), {
      year: input.asOfYear,
      month: input.asOfMonth,
    })
    if (mortgage) warnings.push(...mortgage.warnings)
    else warnings.push('The loan details show a loan that is already repaid, so the payment is treated as an ordinary cost.')
  }
  const extraPrincipal = mortgage ? round2(mortgage.extraMonthly * Math.min(12, mortgage.remainingMonths)) : 0

  const needs = round2(sum(lines.filter((line) => line.kind === 'need').map((line) => line.annual)))
  const wants = round2(sum(lines.filter((line) => line.kind === 'want').map((line) => line.annual)))
  const savingLines = round2(sum(lines.filter((line) => line.kind === 'saving').map((line) => line.annual)))
  const expenseLines = round2(needs + wants + savingLines)
  const leftover = round2(takeHome - expenseLines - extraPrincipal)
  const shortfall = leftover < -MONEY_EPSILON

  // The 50/30/20 split is measured on pay after tax. Pre-tax retirement and benefit premiums are added back
  // so that people who save at work and people who save from their paycheck are compared fairly.
  const base = round2(takeHome + retirement + benefits)
  const splitNeeds = needs + benefits
  const splitSavings = savingLines + extraPrincipal + retirement
  const options = input.options
  const split = {
    base,
    needs: share(splitNeeds, base, options.targetNeeds),
    wants: share(wants, base, options.targetWants),
    savings: share(splitSavings, base, options.targetSavings),
    unassigned: share(Math.max(0, leftover), base, 0),
  }
  const savingsRate = base > 0 ? (base - splitNeeds - wants) / base : null

  const categories = BUDGET_CATEGORIES.map((meta) => ({
    category: meta.id,
    label: meta.label,
    annual: round2(sum(lines.filter((line) => line.category === meta.id).map((line) => line.annual))),
  })).filter((item) => item.annual > MONEY_EPSILON)

  const housingAnnual = sum(lines.filter((line) => line.category === 'housing').map((line) => line.annual))
  const debtAnnual = sum(lines.filter((line) => line.category === 'debt').map((line) => line.annual))
  const housing = {
    monthly: round2(housingAnnual / 12),
    shareOfTakeHome: takeHome > 0 && housingAnnual > 0 ? housingAnnual / takeHome : null,
    shareOfGross: gross && gross > 0 && housingAnnual > 0 ? housingAnnual / gross : null,
    backEndDti: gross && gross > 0 && housingAnnual + debtAnnual > 0 ? (housingAnnual + debtAnnual) / gross : null,
  }

  const irregular = lines.filter((line) => isNonMonthly(line.period))
  const nonMonthly = {
    count: irregular.length,
    annual: round2(sum(irregular.map((line) => line.annual))),
    monthlySetAside: round2(sum(irregular.map((line) => line.annual)) / 12),
  }
  const subscriptionsAnnual = round2(sum(lines.filter((line) => line.category === 'subscriptions').map((line) => line.annual)))

  const paycheckIncome = input.incomes.find((income) => paycheckPeriod(income.period))
  const extraChecks = paycheckIncome ? perYear(paycheckIncome.period) - 12 * Math.floor(perYear(paycheckIncome.period) / 12) : 0
  const paychecks = paycheckIncome && extraChecks > 0 ? { perYear: perYear(paycheckIncome.period), extraMonths: extraChecks } : null

  const needsMonthly = splitNeeds / 12
  const emergency = {
    needsMonthly: round2(needsMonthly),
    targetLow: round2(needsMonthly * 3),
    targetHigh: round2(needsMonthly * 6),
    runwayMonths: options.emergencyFund > 0 && needsMonthly > 0 ? options.emergencyFund / needsMonthly : null,
  }

  const principalYear = mortgage?.years[1]?.principal ?? 0
  const netWorthGrowth = {
    savings: savingLines,
    retirement,
    match: employerMatch,
    principal: round2(principalYear),
    total: round2(savingLines + retirement + employerMatch + principalYear),
  }

  const grossLines = incomeLines.filter((line) => line.basis === 'gross')
  const takeHomeSlices = anyGross
    ? [
        { label: 'Take-home pay', amount: round2(sum(grossLines.map((line) => line.takeHome))) },
        { label: 'Income tax', amount: round2(sum(grossLines.map((line) => line.incomeTax))) },
        { label: 'Payroll taxes', amount: round2(sum(grossLines.map((line) => line.payrollTax))) },
        { label: 'Retirement (pre-tax)', amount: round2(sum(grossLines.map((line) => line.retirement))) },
        { label: 'Benefit premiums', amount: round2(sum(grossLines.map((line) => line.benefits))) },
      ].filter((slice) => slice.amount > MONEY_EPSILON)
    : []

  const display = resolveDisplay(options.display, input.incomes)
  const flows = buildFlows({
    incomes: incomeLines,
    lines,
    takeHome,
    leftover,
    extraPrincipal,
    showLines: options.showLines,
    loanLineId: loanExpense?.id,
    mortgage,
  })

  const result: BudgetResult = {
    status: anyGross ? 'approximate' : 'success',
    warnings,
    asOf: { year: input.asOfYear, month: input.asOfMonth },
    display,
    income: {
      anyGross,
      allGross,
      gross,
      takeHome,
      federalTax: household.federalTax,
      regionalTax: household.regionalTax,
      payrollTax: household.payrollTax,
      payrollLabels: household.payrollLabels,
      preTaxRetirement: retirement,
      employerMatch,
      benefits,
      effectiveRate: gross && gross > 0 ? taxes / gross : null,
      marginalRate: household.marginalRate,
      lines: incomeLines,
    },
    lines,
    categories,
    totals: { needs, wants, savingLines, expenseLines, extraPrincipal },
    leftover,
    shortfall,
    monthlyLeftover: round2(leftover / 12),
    split,
    savingsRate,
    netWorthGrowth,
    mortgage,
    investment: projectInvestments(input.investment, {
      budgetMonthlyContribution: savingLines / 12 + (retirement + employerMatch) / 12,
      mortgage,
      asOf: { year: input.asOfYear, month: input.asOfMonth },
    }),
    emergency,
    nonMonthly,
    subscriptionsAnnual,
    paychecks,
    housing,
    insights: [],
    takeHomeSlices,
    flows,
    taxConfigVersion: household.taxConfigVersion,
    coverage: household.coverage,
  }
  result.insights = buildInsights(input, result)
  return result
}

const money = (value: number) => formatCurrency(value)
const pct = (value: number) => `${Math.round(value)}%`

function durationText(months: number): string {
  const years = Math.floor(months / 12)
  const rest = months % 12
  const parts = []
  if (years > 0) parts.push(`${years} year${years === 1 ? '' : 's'}`)
  if (rest > 0) parts.push(`${rest} month${rest === 1 ? '' : 's'}`)
  return parts.join(' and ') || 'no time'
}

function buildInsights(input: BudgetInput, result: BudgetResult): BudgetInsight[] {
  const insights: BudgetInsight[] = []
  const { split, mortgage } = result

  if (result.shortfall) {
    insights.push({
      id: 'shortfall',
      tone: 'warn',
      title: 'Spending is more than your income',
      detail: `Planned spending is ${money(-result.monthlyLeftover)} a month above take-home pay. Trim a want or raise income to close the gap.`,
    })
  } else if (result.leftover > MONEY_EPSILON) {
    insights.push({
      id: 'unassigned',
      tone: 'info',
      title: `${money(result.monthlyLeftover)} a month has no job yet`,
      detail: 'Give leftover money a purpose, such as savings, extra mortgage principal or a goal. Money without a plan tends to disappear.',
    })
  }

  if (split.base > 0 && result.lines.length > 0) {
    if (split.needs.percent > split.needs.target + 5) {
      insights.push({
        id: 'needs-high',
        tone: 'warn',
        title: `Needs are ${pct(split.needs.percent)} of pay after tax`,
        detail: `Your target is ${pct(split.needs.target)}. Housing, utilities, food, insurance and debt payments are the biggest levers.`,
      })
    }
    if (split.wants.percent > split.wants.target + 5) {
      insights.push({
        id: 'wants-high',
        tone: 'info',
        title: `Wants are ${pct(split.wants.percent)} of pay after tax`,
        detail: `Your target is ${pct(split.wants.target)}. Subscriptions, dining out and lifestyle spending are the easiest to adjust.`,
      })
    }
  }

  if (result.savingsRate != null && split.base > 0 && !result.shortfall) {
    const rate = result.savingsRate * 100
    insights.push({
      id: 'savings-rate',
      tone: rate >= 20 ? 'good' : 'info',
      title: `You save or invest ${pct(rate)} of pay after tax`,
      detail:
        rate >= 20
          ? 'That is at or above the common 20% guideline, counting retirement contributions and unspent money.'
          : 'The common guideline is 20% or more, counting retirement contributions and unspent money.',
    })
  }

  const housingShare = result.housing.shareOfGross ?? result.housing.shareOfTakeHome
  const housingLimit = result.housing.shareOfGross != null ? 0.28 : 0.35
  if (housingShare != null && housingShare > housingLimit) {
    insights.push({
      id: 'housing-share',
      tone: 'warn',
      title: `Housing is ${pct(housingShare * 100)} of ${result.housing.shareOfGross != null ? 'gross' : 'take-home'} pay`,
      detail:
        result.housing.shareOfGross != null
          ? 'Lenders often look for housing at or below 28% of gross income.'
          : 'A common guideline is to keep housing at or below about a third of take-home pay.',
    })
  }

  if (mortgage) {
    insights.push({
      id: 'mortgage-split',
      tone: 'info',
      title: `${pct(mortgage.principalShareNow * 100)} of your mortgage payment reduces what you owe`,
      detail: `This month ${money(mortgage.thisMonthPrincipal)} goes to principal and ${money(mortgage.thisMonthInterest)} to interest${
        mortgage.principalShareIn5Years != null ? `. In five years the principal share is ${pct(mortgage.principalShareIn5Years * 100)}` : ''
      }.`,
    })
    if (mortgage.extraMonthly > 0 && mortgage.interestSaved > 0) {
      insights.push({
        id: 'mortgage-extra',
        tone: 'good',
        title: `Extra principal saves ${money(mortgage.interestSaved)} in interest`,
        detail: `Paying ${money(mortgage.extraMonthly)} more each month clears the loan ${durationText(mortgage.monthsSaved)} sooner.`,
      })
    }
  }

  if (result.nonMonthly.count > 0) {
    insights.push({
      id: 'non-monthly',
      tone: 'info',
      title: result.nonMonthly.count === 1 ? '1 bill arrives less often than monthly' : `${result.nonMonthly.count} bills arrive less often than monthly`,
      detail: `${result.nonMonthly.count === 1 ? 'It adds' : 'They add'} up to ${money(result.nonMonthly.annual)} a year. Setting aside ${money(result.nonMonthly.monthlySetAside)} a month keeps them from becoming surprises.`,
    })
  }

  if (result.emergency.runwayMonths != null) {
    const months = result.emergency.runwayMonths
    insights.push({
      id: 'emergency',
      tone: months >= 3 ? 'good' : 'warn',
      title: `Your emergency fund covers ${months.toFixed(1)} months of needs`,
      detail: `A common target is 3 to 6 months, or ${money(result.emergency.targetLow)} to ${money(result.emergency.targetHigh)} for your needs.`,
    })
  } else if (result.emergency.needsMonthly > 0) {
    insights.push({
      id: 'emergency-target',
      tone: 'info',
      title: `A 3 to 6 month emergency fund is ${money(result.emergency.targetLow)} to ${money(result.emergency.targetHigh)}`,
      detail: 'Enter what you have set aside in Plan options to see how many months it covers.',
    })
  }

  if (result.subscriptionsAnnual > MONEY_EPSILON) {
    insights.push({
      id: 'subscriptions',
      tone: 'info',
      title: `Subscriptions cost ${money(result.subscriptionsAnnual)} a year`,
      detail: 'A quick review of what you still use is often the fastest saving.',
    })
  }

  if (result.paychecks) {
    insights.push({
      id: 'paychecks',
      tone: 'info',
      title: `${result.paychecks.extraMonths} months a year have an extra paycheck`,
      detail: `You are paid ${result.paychecks.perYear} times a year. Those extra checks are not needed for regular bills, so they are a good place to start saving or paying down debt.`,
    })
  }

  for (const income of input.incomes) {
    if (income.basis !== 'gross' || !(income.matchPercent && income.matchCapPercent)) continue
    const line = result.income.lines.find((item) => item.id === income.id)
    if (!line?.annualGross) continue
    const contributed = income.retirementPercent ?? 0
    if (contributed < income.matchCapPercent) {
      const missed = line.annualGross * ((income.matchCapPercent - contributed) / 100) * (income.matchPercent / 100)
      insights.push({
        id: `match-${income.id}`,
        tone: 'warn',
        title: `${money(missed)} a year of employer match is unclaimed`,
        detail: `Your employer matches up to ${income.matchCapPercent}% of pay and you contribute ${contributed}%.`,
      })
    }
  }

  const investment = result.investment
  if (investment?.payoff && investment.payoff.investmentAtPayoff != null) {
    const payoff = investment.payoff
    insights.push({
      id: 'investment-payoff',
      tone: 'info',
      title: `Your investments are projected to reach ${money(payoff.investmentAtPayoff!)} by the time the mortgage is paid off${payoff.date ? ` in ${payoff.date}` : ''}`,
      detail: `This assumes a ${investment.returnRate}% yearly return and ${money(investment.monthlyContribution)} added each month.${investment.adjustedForInflation ? ` Amounts are in today's money at ${investment.inflationRate}% inflation.` : ''} After the payoff, the mortgage payment could go toward investing as well.`,
    })
  } else if (investment && investment.endingBalance > investment.startingAmount) {
    insights.push({
      id: 'investment-growth',
      tone: 'info',
      title: `Your investments are projected to reach ${money(investment.endingRealBalance)} in ${investment.years} years`,
      detail: `This assumes a ${investment.returnRate}% yearly return and ${money(investment.monthlyContribution)} added each month.${investment.adjustedForInflation ? ` Amounts are in today's money at ${investment.inflationRate}% inflation.` : ''}`,
    })
  }

  return insights
}

export function explainBudget(_input: BudgetInput, result: BudgetResult): CalculationExplanation {
  const per = (annual: number) => annual / result.display.perYear
  const steps = [
    { label: 'Take-home income', result: money(per(result.income.takeHome)) },
    ...(result.income.anyGross
      ? [
          { label: 'Income tax and payroll taxes', result: money(per(result.income.federalTax + result.income.regionalTax + result.income.payrollTax)) },
          { label: 'Pre-tax retirement', result: money(per(result.income.preTaxRetirement)) },
        ]
      : []),
    { label: 'Needs', result: money(per(result.totals.needs + result.income.benefits)) },
    { label: 'Wants', result: money(per(result.totals.wants)) },
    { label: 'Saving and investing', result: money(per(result.totals.savingLines + result.totals.extraPrincipal)) },
    { label: result.shortfall ? 'Shortfall' : 'Left over', result: money(per(result.leftover)) },
  ]
  const assumptions = [
    `Amounts are converted to a yearly total and divided by ${result.display.perYear} to show ${result.display.label}.`,
    'The needs, wants and saving split is measured on pay after tax, with pre-tax retirement and benefit premiums added back.',
    'The savings rate is the share of pay after tax that is not spent on needs or wants, including retirement contributions and unspent money. Mortgage principal is shown separately.',
    ...(result.mortgage
      ? [
          result.mortgage.basis === 'statement'
            ? 'Mortgage figures use the balance and payment you entered and assume the rate stays the same.'
            : 'Mortgage figures follow the original loan terms and assume the rate stays the same.',
          ...(result.mortgage.homeValue != null
            ? ['Equity is the home value after your assumed yearly price change, less the loan balance. It ignores selling costs.']
            : []),
        ]
      : []),
    ...(result.income.anyGross
      ? [
          'Take-home pay for gross incomes is a 2026 estimate from statutory brackets and employee payroll contributions, not a tax return.',
          ...(result.coverage ? [`Not modeled: ${result.coverage.excluded.slice(0, 3).join('; ')}.`] : []),
        ]
      : []),
    ...(result.investment
      ? [
          `Investments grow monthly at a steady ${result.investment.returnRate}% a year, with contributions added at the end of each month. Actual returns vary from year to year, and taxes and fees are not included.`,
          ...(result.investment.adjustedForInflation
            ? [`Investment and mortgage amounts on the timeline are shown in today's money using ${result.investment.inflationRate}% yearly inflation.`]
            : ['Investment amounts on the timeline are in future money and are not adjusted for inflation.']),
          result.investment.contributionSource === 'budget'
            ? 'Monthly investment contributions come from the saving lines in the budget, plus pre-tax retirement and employer match.'
            : result.investment.contributionSource === 'custom'
              ? 'Monthly investment contributions use the amount you entered.'
              : 'No new contributions are added to the investments.',
        ]
      : []),
  ]
  return { title: 'How the budget adds up', steps, assumptions }
}

export function buildBudgetCharts(result: BudgetResult): ChartData[] {
  const divisor = result.display.perYear
  const scale = (value: number) => round2(value / divisor)
  const charts: ChartData[] = []

  if (result.flows.links.length > 0) {
    charts.push({
      type: 'sankey',
      title: `Where your money goes (${result.display.label})`,
      valueFormat: 'currency',
      series: [],
      flows: {
        nodes: result.flows.nodes,
        links: result.flows.links.map((link) => ({ ...link, value: scale(link.value) })).filter((link) => link.value > MONEY_EPSILON),
      },
    })
  }

  const spending = [
    ...result.categories.map((item) => ({ x: item.label, y: scale(item.annual) })),
    ...(result.totals.extraPrincipal > 0 ? [{ x: 'Extra mortgage principal', y: scale(result.totals.extraPrincipal) }] : []),
    ...(result.leftover > MONEY_EPSILON ? [{ x: 'Left over', y: scale(result.leftover) }] : []),
  ].filter((slice) => slice.y > 0)
  if (spending.length > 0) {
    charts.push({
      type: 'pie',
      title: `Spending by category (${result.display.label})`,
      valueFormat: 'currency',
      series: [{ name: 'Spending', data: spending }],
    })
  }

  const { split } = result
  const groups = [
    { x: 'Needs', y: scale(split.needs.amount) },
    { x: 'Wants', y: scale(split.wants.amount) },
    { x: 'Saving and investing', y: scale(split.savings.amount) },
    { x: 'Not assigned', y: scale(split.unassigned.amount) },
  ].filter((slice) => slice.y > 0)
  if (groups.length > 0) {
    charts.push({
      type: 'pie',
      title: `Needs, wants and saving (${result.display.label})`,
      valueFormat: 'currency',
      series: [{ name: 'Split', data: groups }],
    })
  }

  if (result.takeHomeSlices.length > 0) {
    charts.push({
      type: 'pie',
      title: `Where gross pay goes (${result.display.label})`,
      valueFormat: 'currency',
      series: [{ name: 'Gross pay', data: result.takeHomeSlices.map((slice) => ({ x: slice.label, y: scale(slice.amount) })) }],
    })
  }

  const mortgage = result.mortgage
  if (mortgage) {
    charts.push({
      type: 'pie',
      title: 'This month’s mortgage payment',
      valueFormat: 'currency',
      series: [
        {
          name: 'Payment',
          data: [
            { x: 'Principal', y: round2(mortgage.thisMonthPrincipal) },
            { x: 'Interest', y: round2(mortgage.thisMonthInterest) },
            ...(mortgage.escrow > 0 ? [{ x: 'Property tax and insurance', y: round2(mortgage.escrow) }] : []),
          ].filter((slice) => slice.y > 0),
        },
      ],
    })
    const years = mortgage.years.slice(1)
    if (years.length > 0) {
      charts.push({
        type: 'bar',
        title: 'Principal vs interest by year',
        stacked: true,
        valueFormat: 'currency',
        xLabel: 'Years from now',
        yLabel: 'Paid',
        series: [
          { name: 'Principal', color: '#163B8C', data: years.map((year) => ({ x: year.year, y: round2(year.principal) })) },
          { name: 'Interest', color: '#4A7FD4', data: years.map((year) => ({ x: year.year, y: round2(year.interest) })) },
        ],
      })
      const equitySeries =
        mortgage.homeValue != null
          ? [{ name: 'Equity', color: '#1F8A5B', data: mortgage.years.map((year) => ({ x: year.year, y: round2(year.equity ?? 0) })) }]
          : []
      charts.push({
        type: 'line',
        title: mortgage.homeValue != null ? 'Loan balance and home equity' : 'Remaining loan balance',
        valueFormat: 'currency',
        xLabel: 'Years from now',
        series: [
          { name: 'Balance', color: '#163B8C', data: mortgage.years.map((year) => ({ x: year.year, y: round2(year.balance) })) },
          ...equitySeries,
        ],
      })
    }
  }

  const investment = result.investment
  if (investment && investment.timeline.length > 1) {
    const points = investment.timeline
    const moneyLabel = investment.adjustedForInflation ? "today's money" : 'future money'
    const expectedName = investment.adjustedForInflation
      ? `Investments at ${investment.returnRate}% (today's money)`
      : `Investments at ${investment.returnRate}%`
    const payoff = investment.payoff
    charts.push({
      type: 'line',
      title: `Investments and mortgage over time (${moneyLabel})`,
      valueFormat: 'currency',
      xLabel: 'Years from now',
      yLabel: 'Value',
      series: [
        { name: expectedName, color: '#1F8A5B', data: points.map((point) => ({ x: point.year, y: point.realBalance })) },
        { name: `Lower return (${investment.lowReturn}%)`, color: '#8FBFA6', dashed: true, data: points.map((point) => ({ x: point.year, y: point.low })) },
        { name: `Higher return (${investment.highReturn}%)`, color: '#0F5C3A', dashed: true, data: points.map((point) => ({ x: point.year, y: point.high })) },
        ...(mortgage ? [{ name: 'Mortgage balance', color: '#163B8C', data: points.filter((point) => point.mortgageBalance != null).map((point) => ({ x: point.year, y: point.mortgageBalance! })) }] : []),
        ...(mortgage && mortgage.homeValue != null ? [{ name: 'Home equity', color: '#9B6C32', data: points.filter((point) => point.equity != null).map((point) => ({ x: point.year, y: point.equity! })) }] : []),
      ],
      annotations: payoff && payoff.withinHorizon
        ? [{ label: `Mortgage paid off${payoff.date ? `: ${payoff.date}` : ''}, ${payoff.yearsFromNow.toFixed(1)} years from now`, x: Math.round(payoff.yearsFromNow * 100) / 100 }]
        : [],
    })
    const yearly = points.slice(1)
    charts.push({
      type: 'bar',
      title: `Return earned each year (${moneyLabel})`,
      valueFormat: 'currency',
      xLabel: 'Years from now',
      yLabel: 'Return earned',
      series: [
        { name: `At ${investment.returnRate}%`, color: '#1F8A5B', data: yearly.map((point) => ({ x: point.year, y: point.earned })) },
        { name: `At ${investment.lowReturn}%`, color: '#8FBFA6', data: yearly.map((point) => ({ x: point.year, y: point.earnedLow })) },
        { name: `At ${investment.highReturn}%`, color: '#0F5C3A', data: yearly.map((point) => ({ x: point.year, y: point.earnedHigh })) },
      ],
    })
  }

  return charts
}

export function buildBudgetTable(result: BudgetResult): TableData {
  const perDisplay = (annual: number) => round2(annual / result.display.perYear)
  const rows = result.lines
    .filter((line) => line.annual > MONEY_EPSILON || line.label.trim() !== '')
    .map((line) => ({
      line: line.label.trim() || categoryMeta(line.category).label,
      category: categoryMeta(line.category).label,
      kind: KIND_LABELS[line.kind],
      entered: `${money(line.entered)} ${periodLabel(line.period)}`,
      amount: perDisplay(line.annual),
      annual: line.annual,
    }))
  return {
    title: `Budget lines (${result.display.label})`,
    columns: [
      { key: 'line', label: 'Line', align: 'left', format: 'text' },
      { key: 'category', label: 'Category', align: 'left', format: 'text' },
      { key: 'kind', label: 'Type', align: 'left', format: 'text' },
      { key: 'entered', label: 'Entered', align: 'left', format: 'text' },
      { key: 'amount', label: `Amount ${result.display.label}`, align: 'right', format: 'currency' },
      { key: 'annual', label: 'Per year', align: 'right', format: 'currency' },
    ],
    rows,
  }
}
