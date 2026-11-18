import type { CreditCard, Entry, Snapshot, Wish } from './types'
import { addMonths, budgetSpending } from './finance.ts'

export type ProjectionPoint = { month: string; balance: number }

/** Debt payment planned for the month `index` months ahead (1 is next month). */
export function plannedDebt(data: Snapshot, index: number) {
  return (
    data.plan.months[index - 1]?.payment ?? (data.plan.feasible ? 0 : data.settings.debt_budget)
  )
}

/** Whether this month's spending already went past the budget. */
export function budgetExceeded(data: Snapshot) {
  return data.settings.budget > 0 && data.summary.spent > data.settings.budget
}

/** Spending planned for the coming months: the budget as a target, or the pace without one. */
export function plannedSpending(data: Snapshot) {
  return data.settings.budget || data.summary.projectedSpending
}

/** Spending expected this month: the current pace once the budget is blown. */
export function currentMonthSpending(data: Snapshot) {
  if (budgetExceeded(data)) return Math.max(data.settings.budget, data.summary.projectedSpending)
  return plannedSpending(data)
}

/** Open bills of this month that will use the budget; they are already set aside in `available`. */
function reservedSpending(data: Snapshot) {
  return (data.bills ?? [])
    .filter(
      (bill) =>
        !bill.paid_entry_id &&
        bill.due_date <= `${data.month}-31` &&
        budgetSpending({ kind: 'expense', category: bill.category } as Entry),
    )
    .reduce((sum, bill) => sum + bill.amount, 0)
}

/** What the current month should end with: available money plus income still due, minus spending still expected. */
export function monthEndBalance(data: Snapshot) {
  const spending = currentMonthSpending(data)
  const incomeDue = Math.max(0, data.settings.monthly_income - data.summary.income)
  const unreserved = Math.max(0, spending - data.summary.spent - reservedSpending(data))
  return data.summary.available + incomeDue - unreserved
}

/**
 * Month-end balances for the next twelve months, starting from this month's expected end. `extra`
 * adds (or, when negative, removes) money in a given month, e.g. a planned purchase.
 */
export function projectBalances(
  data: Snapshot,
  options: { incomeFactor?: (index: number) => number; extra?: (month: string) => number } = {},
): ProjectionPoint[] {
  const spending = plannedSpending(data)
  let balance = monthEndBalance(data) + (options.extra?.(data.month) ?? 0)
  const points = [{ month: data.month, balance }]
  for (let index = 1; index <= 12; index++) {
    const month = addMonths(data.month, index)
    const debt = plannedDebt(data, index)
    const income = Math.round(data.settings.monthly_income * (options.incomeFactor?.(index) ?? 1))
    balance += income - spending - debt + (options.extra?.(month) ?? 0)
    points.push({ month, balance })
  }
  return points
}

export function wishInstallment(wish: Pick<Wish, 'price' | 'installments' | 'monthly_rate'>) {
  const rate = wish.monthly_rate / 10000
  if (wish.installments <= 1) return wish.price
  return rate
    ? Math.round((wish.price * rate) / (1 - Math.pow(1 + rate, -wish.installments)))
    : Math.ceil(wish.price / wish.installments)
}

/**
 * Cash leaving the account per month: on a card, payments start with the next bill; without a
 * card, a single payment leaves in the purchase month.
 */
export function wishPayments(wish: Wish) {
  const month = wish.target_date.slice(0, 7)
  const payments = new Map<string, number>()
  if (!wish.card_id && wish.installments <= 1) return payments.set(month, wish.price)
  const installment = wishInstallment(wish)
  for (let index = 1; index <= wish.installments; index++)
    payments.set(addMonths(month, index), installment)
  return payments
}

export function paymentsOf(wishes: Wish[]) {
  return (month: string) =>
    -wishes.reduce((sum, wish) => sum + (wishPayments(wish).get(month) ?? 0), 0)
}

export type WishVerdict = {
  status: 'fits' | 'tight' | 'no'
  installment: number
  total: number
  limit: { available: number; gap: number } | null
  tightest: ProjectionPoint
  /** This month's expected end when it is already negative without the wish, else 0. */
  deficit: number
  surplus: number
  monthsToSave: number | null
}

/**
 * Below this month-end balance the plan still works but leaves no cushion. A deficit the month
 * already has without the wish is taken out first, so the status reflects the wish's own impact.
 */
const CUSHION = 20000

/** Card debt the plan still expects before the month of a planned purchase. */
function debtBefore(data: Snapshot, card: CreditCard, wish: Wish) {
  const month = wish.target_date.slice(0, 7)
  const previous = data.plan.months.filter((row) => row.month < month).at(-1)
  return previous?.balances[card.id] ?? card.debt
}

export function evaluateWish(data: Snapshot, wish: Wish): WishVerdict {
  const installment = wishInstallment(wish)
  const total =
    wish.installments <= 1 || !wish.monthly_rate ? wish.price : installment * wish.installments
  const card = data.cards.find((item) => item.id === wish.card_id)
  const available =
    card && card.credit_limit ? card.credit_limit - debtBefore(data, card, wish) : null
  const limit = available === null ? null : { available, gap: Math.max(0, wish.price - available) }
  const without = projectBalances(data)
  const withWish = projectBalances(data, { extra: paymentsOf([wish]) })
  const from = wish.target_date.slice(0, 7)
  const affected = withWish.filter((point) => point.month >= from)
  const tightest = (affected.length ? affected : withWish).reduce((min, point) =>
    point.balance < min.balance ? point : min,
  )
  const spending = plannedSpending(data)
  const surplus = data.settings.monthly_income - spending - plannedDebt(data, 1)
  const saved = without.findIndex((point) => point.balance >= wish.price)
  const deficit = Math.min(0, without[0].balance)
  const headroom = tightest.balance - deficit
  const status =
    headroom < 0 || (limit && limit.gap > 0) ? 'no' : headroom < CUSHION ? 'tight' : 'fits'
  return {
    status,
    installment,
    total,
    limit,
    tightest,
    deficit,
    surplus,
    monthsToSave: saved < 0 ? null : saved,
  }
}
