import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculatePlan, calculateSummary, debtDueIn, ledgerTotals } from '../shared/finance.ts'
import { evaluateWish, monthEndBalance, projectBalances } from '../shared/projection.ts'
import type { Bill, CreditCard, Entry, Settings, Snapshot, Wish } from '../shared/types.ts'

const MONTH = '2026-11'
const TODAY = '2026-11-10'

const bankEntry = (
  kind: 'income' | 'expense',
  amount: number,
  category: string,
  date: string,
  extra: Partial<Entry> = {},
): Entry => ({
  id: crypto.randomUUID(),
  owner_id: 'camila',
  space_id: null,
  owner_name: 'Camila',
  kind,
  description: category,
  category,
  amount,
  date,
  created_at: `${date}T12:00:00Z`,
  bank_account_id: 'nubank-conta',
  bank_active: 1,
  ...extra,
})

const settings: Settings = {
  budget: 90_000,
  debt_budget: 213_600,
  opening_balance: 0,
  manual_opening_balance: 0,
  monthly_income: 340_000,
  strategy: 'avalanche',
}

const card: CreditCard = {
  id: 'platinum',
  owner_id: 'camila',
  space_id: null,
  owner_name: 'Camila',
  name: 'platinum',
  last_four: '',
  credit_limit: 730_000,
  debt: 591_558,
  initial_debt: 591_558,
  monthly_rate: 0,
  due_day: 16,
  color: '#7a3fc2',
  bills: [{ month: '2026-12' }],
} as CreditCard

const entries: Entry[] = [
  bankEntry('income', 300_000, 'Salário', '2026-10-29'),
  bankEntry('income', 16_300, 'Sem categoria', '2026-11-03'),
  bankEntry('income', 1_263, 'Sem categoria', '2026-11-02'),
  bankEntry('income', 80_000, 'Movimentação interna', '2026-11-02'),
  bankEntry('expense', 80_000, 'Movimentação interna', '2026-11-02'),
  bankEntry('expense', 12_274, 'Educação', '2026-11-02', {
    card_id: 'platinum',
    installment: '1/9',
  }),
  bankEntry('expense', 8_999, 'Outros', '2026-11-05', { card_id: 'platinum', installment: '3/10' }),
  bankEntry('expense', 50_000, 'Investimentos', '2026-11-04'),
  bankEntry('expense', 5_090, 'Mercado', '2026-11-06'),
  bankEntry('expense', 12_492, 'Transporte', '2026-11-07'),
  bankEntry('expense', 6_500, 'Estética', '2026-11-08', { one_off: 1 }),
  bankEntry('expense', 20_000, 'Dívidas', '2026-11-09'),
  bankEntry('expense', 15_500, 'Estética', '2026-11-16', {
    card_id: 'platinum',
    installment: '2/2',
  }),
]

const bills = [
  { id: 'internet', amount: 9_990, due_date: '2026-11-20', paid_entry_id: null },
] as unknown as Bill[]

const wish = {
  id: 'notebook',
  owner_id: 'camila',
  space_id: null,
  owner_name: 'Camila',
  name: 'Notebook',
  price: 350_000,
  installments: 10,
  monthly_rate: 0,
  card_id: 'platinum',
  target_date: '2026-11-25',
  simulate: 0,
} as unknown as Wish

function snapshot(): Snapshot {
  const summary = calculateSummary(
    entries,
    bills,
    settings,
    MONTH,
    TODAY,
    50_186,
    ledgerTotals(entries, TODAY),
    debtDueIn([card], MONTH),
  )
  const plan = calculatePlan([card], settings, MONTH)
  return {
    month: MONTH,
    today: TODAY,
    scope: 'minha',
    entries,
    bills,
    cards: [card],
    wishes: [wish],
    settings,
    summary,
    plan,
  } as unknown as Snapshot
}

test('cenário de um mês: receita ignora o Pix no crédito e o salário do mês anterior', () => {
  // Arrange
  const data = snapshot()

  // Act
  const { income } = data.summary

  // Assert
  assert.equal(income, 16_300 + 1_263)
})

test('cenário de um mês: gasto conta a parcela 1/9 e o pontual, sem fatura, investimento, parcela antiga nem data futura', () => {
  // Arrange
  const data = snapshot()

  // Act
  const { spent, categories } = data.summary

  // Assert
  assert.equal(spent, 12_274 + 5_090 + 12_492 + 6_500)
  assert.deepEqual(
    categories.map((category) => category.name),
    ['Transporte', 'Educação', 'Estética', 'Mercado'],
  )
})

test('cenário de um mês: disponível e limite diário usam o saldo do banco menos a conta a vencer', () => {
  // Arrange
  const data = snapshot()

  // Act
  const { balance, reserved, available, dailyAllowance, daysRemaining } = data.summary

  // Assert
  assert.equal(balance, 50_186)
  assert.equal(reserved, 9_990)
  assert.equal(available, 50_186 - 9_990)
  assert.equal(daysRemaining, 21)
  assert.equal(dailyAllowance, Math.floor((50_186 - 9_990) / 21))
})

test('cenário de um mês: ritmo projeta só o gasto recorrente e soma o pontual uma vez', () => {
  // Arrange
  const data = snapshot()

  // Act
  const { projectedSpending } = data.summary

  // Assert
  assert.equal(projectedSpending, Math.round(((36_356 - 6_500) / 10) * 30) + 6_500)
})

test('cenário de um mês: fim do mês soma a receita que falta e desconta o orçamento que falta', () => {
  // Arrange
  const data = snapshot()

  // Act
  const end = monthEndBalance(data)

  // Assert
  assert.equal(end, 40_196 + (340_000 - 17_563) - (90_000 - 36_356 - 9_990))
})

test('cenário de um mês: plano quita o cartão em fevereiro e a projeção acompanha', () => {
  // Arrange
  const data = snapshot()

  // Act
  const points = projectBalances(data)

  // Assert
  assert.equal(data.plan.payoffDate, '2027-02')
  assert.deepEqual(
    data.plan.months.map((month) => month.payment),
    [213_600, 213_600, 164_358],
  )
  assert.equal(points[1].balance - points[0].balance, 340_000 - 90_000 - 213_600)
  assert.equal(points[4].balance - points[3].balance, 340_000 - 90_000)
})

test('cenário de um mês: desejo no cartão sem limite não cabe, e a sobra já desconta a dívida', () => {
  // Arrange
  const data = snapshot()

  // Act
  const verdict = evaluateWish(data, wish)

  // Assert
  assert.equal(verdict.status, 'no')
  assert.deepEqual(verdict.limit, { available: 138_442, gap: 211_558 })
  assert.equal(verdict.surplus, 340_000 - 90_000 - 213_600)
  assert.equal(verdict.total, 350_000)
})
