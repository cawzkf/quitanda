import type { Bill, CreditCard, Entry, Plan, Settings, Summary } from './types'

export function todayInManaus() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export function addMonths(month: string, count: number) {
  const date = new Date(`${month}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + count)
  return date.toISOString().slice(0, 7)
}

const payoffOrder = (cards: CreditCard[], settings: Settings) =>
  cards
    .filter((card) => card.debt > 0)
    .sort((a, b) =>
      settings.strategy === 'snowball'
        ? a.debt - b.debt || b.monthly_rate - a.monthly_rate
        : b.monthly_rate - a.monthly_rate || a.debt - b.debt,
    )

/** Amounts are integer centavos. Interest is rounded once per card per month. */
export function calculatePlan(cards: CreditCard[], settings: Settings, month: string): Plan {
  const active = payoffOrder(cards, settings)
  const totalDebt = active.reduce((n, card) => n + card.debt, 0)
  const initialDebt = cards.reduce((n, card) => n + card.initial_debt, 0)
  const balances = Object.fromEntries(active.map((card) => [card.id, card.debt]))
  const months: Plan['months'] = []
  let totalInterest = 0
  let totalPaid = 0
  for (
    let i = 1;
    i <= 360 && Object.values(balances).some((value) => value > 0) && settings.debt_budget > 0;
    i++
  ) {
    let interest = 0
    for (const card of active) {
      const charge = Math.round((balances[card.id] * card.monthly_rate) / 10000)
      interest += charge
      balances[card.id] += charge
    }
    if (interest >= settings.debt_budget) break
    let available = settings.debt_budget
    for (const card of active) {
      const payment = Math.min(available, balances[card.id])
      balances[card.id] -= payment
      available -= payment
    }
    const payment = settings.debt_budget - available
    const remaining = Object.values(balances).reduce((sum, value) => sum + value, 0)
    totalInterest += interest
    totalPaid += payment
    months.push({
      month: addMonths(month, i),
      payment,
      interest,
      remaining,
      balances: { ...balances },
    })
    if (!Number.isSafeInteger(remaining)) break
  }
  const feasible = totalDebt === 0 || (months.length > 0 && months.at(-1)!.remaining === 0)
  return {
    months,
    totalDebt,
    totalInterest,
    totalPaid,
    paidRatio: initialDebt ? Math.max(0, Math.min(1, (initialDebt - totalDebt) / initialDebt)) : 0,
    feasible,
    payoffDate: totalDebt && feasible ? months.at(-1)!.month : null,
    order: active.map(({ id, name, debt, monthly_rate }) => ({ id, name, debt, monthly_rate })),
  }
}

/** Difference between a bank's card balance and its bills that is treated as rounding. */
const BILL_ROUNDING = 100

type CardSchedule = {
  card: CreditCard
  current: number
  free: number
  future: Map<string, number>
}

/** Splits a card debt into bills due by `month`, later bills and debt outside any bill. */
function cardSchedule(card: CreditCard, month: string): CardSchedule {
  const bills = card.bank_account_id
    ? [...(card.bills ?? [])].sort((a, b) => a.month.localeCompare(b.month))
    : []
  const future = new Map<string, number>()
  let free = card.debt
  let current = 0
  for (const bill of bills) {
    const amount = Math.min(free, bill.amount || 0)
    free -= amount
    if (bill.month <= month) current += amount
    else future.set(bill.month, amount)
  }
  const last = [...future.keys()].at(-1)
  if (last && free > 0 && free <= BILL_ROUNDING) {
    future.set(last, future.get(last)! + free)
    free = 0
  }
  return { card, current, free, future }
}

/**
 * Pays each bill in its own month, without anticipating installments. The reserve left after the
 * bills goes to debt outside them, the only part that accrues the card's monthly rate here.
 */
export function calculateBillPlan(cards: CreditCard[], settings: Settings, month: string): Plan {
  const active = payoffOrder(cards, settings)
  const schedules = active.map((card) => cardSchedule(card, month))
  const totalDebt = active.reduce((n, card) => n + card.debt, 0)
  const initialDebt = cards.reduce((n, card) => n + card.initial_debt, 0)
  const owed = (item: CardSchedule) =>
    item.free + [...item.future.values()].reduce((sum, value) => sum + value, 0)
  const months: Plan['months'] = []
  let totalInterest = 0
  let totalPaid = 0
  for (let i = 1; i <= 360 && schedules.some((item) => owed(item) > 0); i++) {
    const current = addMonths(month, i)
    let interest = 0
    let committed = 0
    for (const item of schedules) {
      const charge = Math.round((item.free * item.card.monthly_rate) / 10000)
      interest += charge
      item.free += charge
      committed += item.future.get(current) ?? 0
      item.future.delete(current)
    }
    let extra = Math.max(0, settings.debt_budget - committed)
    let extraPaid = 0
    for (const item of schedules) {
      const paid = Math.min(extra, item.free)
      item.free -= paid
      extra -= paid
      extraPaid += paid
    }
    const payment = committed + extraPaid
    const remaining = schedules.reduce((sum, item) => sum + owed(item), 0)
    totalInterest += interest
    totalPaid += payment
    months.push({
      month: current,
      payment,
      committed,
      interest,
      remaining,
      balances: Object.fromEntries(schedules.map((item) => [item.card.id, owed(item)])),
    })
    const stuck =
      remaining > 0 && extraPaid <= interest && schedules.every((item) => !item.future.size)
    if (stuck || !Number.isSafeInteger(remaining)) break
  }
  const left = schedules.reduce((sum, item) => sum + owed(item), 0)
  const feasible = left === 0
  return {
    months,
    totalDebt,
    totalInterest,
    totalPaid,
    paidRatio: initialDebt ? Math.max(0, Math.min(1, (initialDebt - totalDebt) / initialDebt)) : 0,
    feasible,
    payoffDate: totalDebt && feasible ? (months.at(-1)?.month ?? month) : null,
    order: active.map(({ id, name, debt, monthly_rate }) => ({ id, name, debt, monthly_rate })),
  }
}

export const followsBills = (settings: Settings) => settings.debt_mode === 'bills'

/** The plan for the mode chosen in the settings. */
export const debtPlan = (cards: CreditCard[], settings: Settings, month: string) =>
  followsBills(settings)
    ? calculateBillPlan(cards, settings, month)
    : calculatePlan(cards, settings, month)

export type DebtItem = { id: string; amount: number }

/** What each card should receive in `month`, before counting payments already made. */
export function monthDebtItems(cards: CreditCard[], settings: Settings, month: string) {
  const schedules = payoffOrder(cards, settings).map((card) => cardSchedule(card, month))
  const bills = followsBills(settings)
  let extra = settings.debt_budget
  if (bills) extra = Math.max(0, extra - schedules.reduce((sum, item) => sum + item.current, 0))
  return schedules.reduce<DebtItem[]>((items, item) => {
    const base = bills ? item.current : 0
    const paid = Math.min(extra, bills ? item.free : item.card.debt)
    extra -= paid
    if (base + paid > 0) items.push({ id: item.card.id, amount: base + paid })
    return items
  }, [])
}

/** Money to keep aside for card debt this month. */
export function monthDebtReserve(cards: CreditCard[], settings: Settings, month: string) {
  if (!followsBills(settings)) return debtDueIn(cards, month) ? settings.debt_budget : 0
  return monthDebtItems(cards, settings, month).reduce((sum, item) => sum + item.amount, 0)
}

/** Takes the month's payments out of the total, keeping each card within its own amount. */
export function pendingDebts(items: DebtItem[], paid: number) {
  let available = Math.max(0, items.reduce((sum, item) => sum + item.amount, 0) - paid)
  return items.reduce<DebtItem[]>((pending, item) => {
    const amount = Math.min(available, item.amount)
    available -= amount
    if (amount > 0) pending.push({ id: item.id, amount })
    return pending
  }, [])
}

/** Card installments after the first belong to their bill and are already part of the card debt. */
export function laterInstallment(installment?: string | null) {
  return !!installment && Number(installment.split('/')[0]) >= 2
}

/** Money that only moves between the person's own accounts, investments or card credit: neither spending nor income. */
export const ownMoney = (entry: Pick<Entry, 'category'>) =>
  entry.category === 'Investimentos' || entry.category === INTERNAL_MOVE

export const INTERNAL_MOVE = 'Movimentação interna'

/** Expenses that use the month's budget: not debt payments, investments or later card installments. */
export const budgetSpending = (entry: Entry) =>
  entry.kind === 'expense' &&
  entry.category !== 'Dívidas' &&
  !ownMoney(entry) &&
  !laterInstallment(entry.installment)

/** Expenses shown by category, debt payments included. */
export const categorizedSpending = (entry: Entry) =>
  entry.kind === 'expense' && !ownMoney(entry) && !laterInstallment(entry.installment)

const NOT_A_REFUND = /parcelamento|limite convertido|pagamento/i

/** A purchase returned on the card: it lowers spending and is never income. */
export const cardRefund = (entry: Entry) =>
  entry.kind === 'income' &&
  !!entry.card_id &&
  entry.category !== 'Dívidas' &&
  !ownMoney(entry) &&
  !NOT_A_REFUND.test(entry.description)

/** Spending per category net of card refunds; categories fully refunded are left out. */
export function categorySpending(entries: Entry[], counted = budgetSpending) {
  const totals = new Map<string, number>()
  for (const entry of entries) {
    const signed = counted(entry) ? entry.amount : cardRefund(entry) ? -entry.amount : 0
    if (signed) totals.set(entry.category, (totals.get(entry.category) ?? 0) + signed)
  }
  for (const [category, amount] of totals) if (amount <= 0) totals.delete(category)
  return totals
}

export type LedgerTotals = { net: number; manualNet: number }

/** Money that really left the account to pay debt; installments on a card are not payments. */
export const debtPayments = (entries: Entry[]) =>
  entries.filter(
    (entry) =>
      entry.kind === 'expense' &&
      entry.category === 'Dívidas' &&
      !entry.card_id &&
      !laterInstallment(entry.installment),
  )

/** Net of account entries up to today; card purchases only leave the account with the bill. */
export function ledgerTotals(entries: Entry[], today: string): LedgerTotals {
  let net = 0
  let manualNet = 0
  for (const entry of entries) {
    if (entry.date > today || entry.card_id) continue
    const signed = entry.kind === 'income' ? entry.amount : -entry.amount
    net += signed
    if (!entry.bank_account_id) manualNet += signed
  }
  return { net, manualNet }
}

/**
 * The monthly debt reserve only binds a month when some card bill is due in it. Bank-linked cards
 * know their open bill month; manual cards are assumed due every month.
 */
export function debtDueIn(cards: CreditCard[], month: string) {
  const owing = cards.filter((card) => card.debt > 0)
  return !owing.length || owing.some((card) => !card.bills?.length || card.bills[0].month <= month)
}

/** Entries only need to cover the month when totals carry the full history. */
export function calculateSummary(
  entries: Entry[],
  bills: Bill[],
  settings: Settings,
  month: string,
  today: string,
  bankBalance?: number,
  totals: LedgerTotals = ledgerTotals(entries, today),
  debtDue = true,
  debtReserve = settings.debt_budget,
): Summary {
  const current = entries.filter((entry) => entry.date.startsWith(month) && entry.date <= today)
  const income = current
    .filter((entry) => entry.kind === 'income' && !entry.card_id && !ownMoney(entry))
    .reduce((n, entry) => n + entry.amount, 0)
  const spent = Math.max(
    0,
    current.reduce(
      (n, entry) =>
        n + (budgetSpending(entry) ? entry.amount : cardRefund(entry) ? -entry.amount : 0),
      0,
    ),
  )
  const debtPaid = debtPayments(current).reduce((n, entry) => n + entry.amount, 0)
  const balance =
    bankBalance === undefined
      ? settings.opening_balance + totals.net
      : bankBalance + (settings.manual_opening_balance ?? 0) + totals.manualNet
  const lastDay = new Date(`${addMonths(month, 1)}-01T12:00:00Z`)
  lastDay.setUTCDate(0)
  const totalDays = lastDay.getUTCDate()
  const elapsed =
    month < today.slice(0, 7) ? totalDays : month > today.slice(0, 7) ? 0 : Number(today.slice(-2))
  const daysRemaining = Math.max(1, totalDays - elapsed + 1)
  const reserved = bills
    .filter((bill) => !bill.paid_entry_id && bill.due_date <= `${month}-${totalDays}`)
    .reduce((n, bill) => n + bill.amount, 0)
  const available = balance - reserved - (debtDue ? Math.max(0, debtReserve - debtPaid) : 0)
  const budgetRemaining = settings.budget > 0 ? settings.budget - spent : available
  const dailyAllowance = Math.max(
    0,
    Math.floor(Math.min(available, budgetRemaining) / daysRemaining),
  )
  const categoryTotals = categorySpending(current)
  const oneOff = current
    .filter((entry) => entry.one_off && budgetSpending(entry))
    .reduce((n, entry) => n + entry.amount, 0)
  const projectedSpending = elapsed
    ? Math.round(((spent - oneOff) / elapsed) * totalDays) + oneOff
    : 0
  return {
    balance,
    income,
    spent,
    reserved,
    available,
    dailyAllowance,
    daysRemaining,
    monthRatio: elapsed / totalDays,
    projectedSpending,
    categories: [...categoryTotals]
      .map(([name, amount]) => ({ name, amount }))
      .sort((a, b) => b.amount - a.amount),
  }
}

const dayIn = (month: string, day: number) => {
  const last = new Date(Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5)), 0)).getUTCDate()
  return `${month}-${String(Math.min(day, last)).padStart(2, '0')}`
}
/** Splits a manual card debt by closing day: purchases after the last closing belong to the next bill. */
export function manualCardBills(
  card: { debt: number; due_day: number; closing_day: number },
  purchases: { date: string; amount: number }[],
  today: string,
) {
  const month = today.slice(0, 7)
  const closeMonth = Number(today.slice(8)) > card.closing_day ? month : addMonths(month, -1)
  const closed = dayIn(closeMonth, card.closing_day)
  const after = purchases
    .filter((row) => row.date > closed)
    .reduce((sum, row) => sum + row.amount, 0)
  const next = Math.min(after, card.debt)
  const billMonth = card.due_day > card.closing_day ? closeMonth : addMonths(closeMonth, 1)
  return [
    { month: billMonth, amount: card.debt - next },
    { month: addMonths(billMonth, 1), amount: next },
  ]
}
