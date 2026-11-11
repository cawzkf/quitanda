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

/** Amounts are integer centavos. Interest is rounded once per card per month. */
export function calculatePlan(cards: CreditCard[], settings: Settings, month: string): Plan {
  const active = cards
    .filter((card) => card.debt > 0)
    .sort((a, b) =>
      settings.strategy === 'snowball'
        ? a.debt - b.debt || b.monthly_rate - a.monthly_rate
        : b.monthly_rate - a.monthly_rate || a.debt - b.debt,
    )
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

/** Card installments after the first belong to their bill and are already part of the card debt. */
export function laterInstallment(installment?: string | null) {
  return !!installment && Number(installment.split('/')[0]) >= 2
}

/** Money that only moves between the person's own accounts, investments or card credit: neither spending nor income. */
export const ownMoney = (entry: Pick<Entry, 'category'>) =>
  entry.category === 'Investimentos' || entry.category === INTERNAL_MOVE

export const INTERNAL_MOVE = 'Movimentação interna'

/**
 * Pairs the account credit of a "Pix no crédito" with the transfer it paid for, same day and
 * amount, so neither counts: the real cost arrives as card installments.
 */
export const creditPixSql = (ownerFilter: string) => `UPDATE entries SET category='${INTERNAL_MOVE}'
  WHERE category!='${INTERNAL_MOVE}' AND bank_account_id IS NOT NULL AND card_id IS NULL AND ${ownerFilter}
  AND (
    (kind='income' AND description LIKE 'Valor adicionado na conta por cart%' AND EXISTS(
      SELECT 1 FROM entries t WHERE t.owner_id=entries.owner_id AND t.kind='expense' AND t.card_id IS NULL
        AND t.bank_account_id IS NOT NULL AND t.date=entries.date AND t.amount=entries.amount))
    OR (kind='expense' AND EXISTS(
      SELECT 1 FROM entries c WHERE c.owner_id=entries.owner_id AND c.kind='income' AND c.card_id IS NULL
        AND c.bank_account_id IS NOT NULL AND c.description LIKE 'Valor adicionado na conta por cart%'
        AND c.date=entries.date AND c.amount=entries.amount))
  )`

/** Expenses that use the month's budget: not debt payments, investments or later card installments. */
export const budgetSpending = (entry: Entry) =>
  entry.kind === 'expense' &&
  entry.category !== 'Dívidas' &&
  !ownMoney(entry) &&
  !laterInstallment(entry.installment)

export type LedgerTotals = { net: number; manualNet: number }

/** Net of entries up to today; manualNet skips entries already reflected in a bank balance. */
export function ledgerTotals(entries: Entry[], today: string): LedgerTotals {
  let net = 0
  let manualNet = 0
  for (const entry of entries) {
    if (entry.date > today) continue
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
): Summary {
  const current = entries.filter((entry) => entry.date.startsWith(month) && entry.date <= today)
  const income = current
    .filter((entry) => entry.kind === 'income' && !ownMoney(entry))
    .reduce((n, entry) => n + entry.amount, 0)
  const spent = current.filter(budgetSpending).reduce((n, entry) => n + entry.amount, 0)
  const debtPaid = current
    .filter(
      (entry) =>
        entry.kind === 'expense' &&
        entry.category === 'Dívidas' &&
        !laterInstallment(entry.installment),
    )
    .reduce((n, entry) => n + entry.amount, 0)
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
  const available =
    balance - reserved - (debtDue ? Math.max(0, settings.debt_budget - debtPaid) : 0)
  const budgetRemaining = settings.budget > 0 ? settings.budget - spent : available
  const dailyAllowance = Math.max(
    0,
    Math.floor(Math.min(available, budgetRemaining) / daysRemaining),
  )
  const categoryTotals = new Map<string, number>()
  current
    .filter(budgetSpending)
    .forEach((entry) =>
      categoryTotals.set(entry.category, (categoryTotals.get(entry.category) ?? 0) + entry.amount),
    )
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
