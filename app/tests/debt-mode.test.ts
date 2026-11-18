import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateBillPlan,
  calculatePlan,
  debtPlan,
  monthDebtReserve,
  pendingDebts,
} from '../shared/finance.ts'
import { paymentsOf, projectBalances } from '../shared/projection.ts'
import type { CreditCard, Settings, Snapshot, Wish } from '../shared/types.ts'

const MONTH = '2026-11'
const settings: Settings = {
  budget: 50_000,
  debt_budget: 5_000,
  opening_balance: 0,
  monthly_income: 100_000,
  strategy: 'avalanche',
  debt_mode: 'bills',
}
const card = (extra: Partial<CreditCard>): CreditCard => ({
  id: 'banco',
  owner_id: 'camila',
  space_id: null,
  owner_name: 'Camila',
  name: 'Cartão',
  last_four: '',
  credit_limit: 100_000,
  debt: 30_000,
  initial_debt: 30_000,
  monthly_rate: 0,
  due_day: 16,
  color: '',
  bank_account_id: 'conta',
  bills: [
    { month: '2026-12', amount: 20_000 },
    { month: '2027-01', amount: 10_000 },
  ],
  ...extra,
})

test('modo faturas: cada mês paga a fatura, mesmo acima da reserva', () => {
  // Arrange
  const cards = [card({})]

  // Act
  const plan = calculateBillPlan(cards, settings, MONTH)

  // Assert
  assert.deepEqual(
    plan.months.map((row) => [row.month, row.payment, row.committed]),
    [
      ['2026-12', 20_000, 20_000],
      ['2027-01', 10_000, 10_000],
    ],
  )
  assert.equal(plan.payoffDate, '2027-01')
  assert.equal(plan.feasible, true)
})

test('modo faturas: a sobra da reserva não antecipa parcelas e paga a dívida fora das faturas', () => {
  // Arrange
  const cards = [card({}), card({ id: 'manual', debt: 10_000, bank_account_id: null, bills: null })]

  // Act
  const plan = calculateBillPlan(cards, { ...settings, debt_budget: 25_000 }, MONTH)

  // Assert
  assert.deepEqual(
    plan.months.map((row) => row.payment),
    [25_000, 15_000],
  )
  assert.deepEqual(plan.months[0].balances, { banco: 10_000, manual: 5_000 })
})

test('modo faturas: a fatura do mês atual vira a reserva e sai do plano futuro', () => {
  // Arrange
  const cards = [
    card({
      debt: 10_000,
      bills: [
        { month: MONTH, amount: 4_000 },
        { month: '2026-12', amount: 6_000 },
      ],
    }),
  ]
  const low = { ...settings, debt_budget: 1_000 }

  // Act
  const plan = calculateBillPlan(cards, low, MONTH)
  const reserve = monthDebtReserve(cards, low, MONTH)

  // Assert
  assert.equal(reserve, 4_000)
  assert.deepEqual(
    plan.months.map((row) => row.payment),
    [6_000],
  )
  assert.deepEqual(pendingDebts([{ id: 'banco', amount: reserve }], 1_500), [
    { id: 'banco', amount: 2_500 },
  ])
})

test('modo faturas: centavo de arredondamento do banco entra na última fatura', () => {
  // Arrange
  const cards = [card({ debt: 30_001 })]

  // Act
  const plan = calculateBillPlan(cards, { ...settings, debt_budget: 0 }, MONTH)

  // Assert
  assert.deepEqual(
    plan.months.map((row) => row.payment),
    [20_000, 10_001],
  )
  assert.equal(plan.feasible, true)
})

test('modo faturas: juros maiores que a sobra da reserva tornam o plano inviável', () => {
  // Arrange
  const cards = [card({ debt: 100_000, monthly_rate: 1_000, bank_account_id: null, bills: null })]

  // Act
  const plan = calculateBillPlan(cards, settings, MONTH)

  // Assert
  assert.equal(plan.feasible, false)
  assert.equal(plan.payoffDate, null)
})

test('modo antecipar: mantém o cálculo pela reserva', () => {
  // Arrange
  const cards = [card({})]
  const early = { ...settings, debt_mode: 'early' as const, debt_budget: 15_000 }

  // Act
  const plan = debtPlan(cards, early, MONTH)

  // Assert
  assert.deepEqual(plan, calculatePlan(cards, early, MONTH))
  assert.deepEqual(
    plan.months.map((row) => row.payment),
    [15_000, 15_000],
  )
})

test('projeção: segue as faturas e soma as parcelas do desejo', () => {
  // Arrange
  const cards = [card({})]
  const wish = {
    price: 6_000,
    installments: 3,
    monthly_rate: 0,
    card_id: 'banco',
    target_date: '2026-12-10',
  } as Wish
  const data = {
    month: MONTH,
    cards,
    settings,
    plan: calculateBillPlan(cards, settings, MONTH),
    summary: { available: 10_000, income: 100_000, spent: 50_000, projectedSpending: 50_000 },
  } as Snapshot

  // Act
  const plain = projectBalances(data)
  const withWish = projectBalances(data, { extra: paymentsOf([wish]) })

  // Assert
  assert.equal(plain[1].balance - plain[0].balance, 100_000 - 50_000 - 20_000)
  assert.equal(plain[3].balance - plain[2].balance, 100_000 - 50_000)
  assert.equal(withWish[2].balance - plain[2].balance, -2_000)
})
