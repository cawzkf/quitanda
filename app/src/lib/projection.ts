import type { Snapshot, Wish } from '../../shared/types'
import { shiftMonth } from './spending'

export type ProjectionPoint = { month: string; balance: number }

/**
 * Month-end balances for the next twelve months, starting from today's balance. `extra` adds
 * (or, when negative, removes) money in a given month, e.g. a planned purchase.
 */
export function projectBalances(
  data: Snapshot,
  options: { incomeFactor?: (index: number) => number; extra?: (month: string) => number } = {},
): ProjectionPoint[] {
  const spending = data.settings.budget || data.summary.projectedSpending
  let balance = data.summary.balance + (options.extra?.(data.month) ?? 0)
  const points = [{ month: data.month, balance }]
  for (let index = 1; index <= 12; index++) {
    const month = shiftMonth(data.month, index)
    const debt =
      data.plan.months[index - 1]?.payment ?? (data.plan.feasible ? 0 : data.settings.debt_budget)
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
    payments.set(shiftMonth(month, index), installment)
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
  surplus: number
  monthsToSave: number | null
}

/** Below this month-end balance the plan still works but leaves no cushion. */
const CUSHION = 20000

export function evaluateWish(data: Snapshot, wish: Wish): WishVerdict {
  const installment = wishInstallment(wish)
  const total =
    wish.installments <= 1 || !wish.monthly_rate ? wish.price : installment * wish.installments
  const card = data.cards.find((item) => item.id === wish.card_id)
  const available = card && card.credit_limit ? card.credit_limit - card.debt : null
  const limit = available === null ? null : { available, gap: Math.max(0, wish.price - available) }
  const without = projectBalances(data)
  const withWish = projectBalances(data, { extra: paymentsOf([wish]) })
  const from = wish.target_date.slice(0, 7)
  const affected = withWish.filter((point) => point.month >= from)
  const tightest = (affected.length ? affected : withWish).reduce((min, point) =>
    point.balance < min.balance ? point : min,
  )
  const spending = data.settings.budget || data.summary.projectedSpending
  const surplus = data.settings.monthly_income - spending
  const saved = without.findIndex((point) => point.balance >= wish.price)
  const status =
    tightest.balance < 0 || (limit && limit.gap > 0)
      ? 'no'
      : tightest.balance < CUSHION
        ? 'tight'
        : 'fits'
  return {
    status,
    installment,
    total,
    limit,
    tightest,
    surplus,
    monthsToSave: saved < 0 ? null : saved,
  }
}
