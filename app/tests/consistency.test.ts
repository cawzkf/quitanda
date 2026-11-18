import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  calculateSummary,
  cardRefund,
  categorizedSpending,
  categorySpending,
  ledgerTotals,
} from '../shared/finance.ts'
import { evaluateWish, monthEndBalance } from '../shared/projection.ts'
import type { Bill, CreditCard, Entry, Settings, Snapshot, Wish } from '../shared/types.ts'

const MONTH = '2026-11'
const TODAY = '2026-11-18'
const settings: Settings = {
  budget: 50_000,
  debt_budget: 20_000,
  opening_balance: 100_000,
  monthly_income: 0,
  strategy: 'avalanche',
  debt_mode: 'early',
}
const entry = (extra: Partial<Entry>) =>
  ({
    id: crypto.randomUUID(),
    kind: 'expense',
    category: 'Outros',
    amount: 10_000,
    date: '2026-11-10',
    description: 'Lançamento',
    card_id: null,
    ...extra,
  }) as Entry
const summary = (entries: Entry[], bills: Bill[] = []) =>
  calculateSummary(entries, bills, settings, MONTH, TODAY)

test('caixa: compra no cartão não reduz o saldo antes do pagamento da fatura', () => {
  // Arrange
  const entries = [entry({ card_id: 'cartao' }), entry({ category: 'Dívidas', amount: 4_000 })]

  // Act
  const totals = ledgerTotals(entries, TODAY)

  // Assert
  assert.deepEqual(totals, { net: -4_000, manualNet: -4_000 })
})

test('receita: crédito lançado no cartão não conta como dinheiro recebido', () => {
  // Arrange
  const entries = [
    entry({ kind: 'income', card_id: 'cartao', description: 'Crédito de parcelamento' }),
    entry({ kind: 'income', amount: 3_000, description: 'Salário' }),
  ]

  // Act
  const result = summary(entries)

  // Assert
  assert.equal(result.income, 3_000)
})

test('dívida: parcela no cartão não abate a reserva; pagamento na conta abate', () => {
  // Arrange
  const entries = [
    entry({ category: 'Dívidas', card_id: 'cartao', installment: '1/3', amount: 9_000 }),
    entry({ category: 'Dívidas', amount: 5_000 }),
  ]

  // Act
  const result = summary(entries)

  // Assert
  assert.equal(result.balance, 95_000)
  assert.equal(result.available, 95_000 - 15_000)
})

test('projeção: pagar uma conta do mês não muda o saldo esperado no fim dele', () => {
  // Arrange
  const bill = {
    id: 'luz',
    category: 'Moradia',
    amount: 10_000,
    due_date: '2026-11-25',
    paid_entry_id: null,
  } as Bill
  const before = { month: MONTH, settings, bills: [bill], summary: summary([], [bill]) } as Snapshot
  const paid = entry({ category: 'Moradia' })
  const after = {
    month: MONTH,
    settings,
    bills: [{ ...bill, paid_entry_id: paid.id }],
    summary: summary([paid], [{ ...bill, paid_entry_id: paid.id }]),
  } as Snapshot

  // Act
  const balances = [monthEndBalance(before), monthEndBalance(after)]

  // Assert
  assert.equal(balances[0], balances[1])
})

test('desejo futuro: usa o limite que o plano libera até a compra', () => {
  // Arrange
  const card = { id: 'cartao', credit_limit: 100_000, debt: 90_000 } as CreditCard
  const wish = {
    price: 50_000,
    installments: 1,
    monthly_rate: 0,
    card_id: 'cartao',
    target_date: '2027-03-10',
  } as Wish
  const months = [
    {
      month: '2026-12',
      payment: 60_000,
      interest: 0,
      remaining: 30_000,
      balances: { cartao: 30_000 },
    },
    { month: '2027-01', payment: 30_000, interest: 0, remaining: 0, balances: { cartao: 0 } },
  ]
  const data = {
    month: MONTH,
    cards: [card],
    bills: [],
    settings: { ...settings, monthly_income: 100_000 },
    plan: { months, feasible: true },
    summary: { available: 100_000, income: 100_000, spent: 50_000, projectedSpending: 50_000 },
  } as unknown as Snapshot

  // Act
  const verdict = evaluateWish(data, wish)

  // Assert
  assert.deepEqual(verdict.limit, { available: 100_000, gap: 0 })
})

test('estorno no cartão: abate o gasto da categoria e não vira receita', () => {
  // Arrange
  const entries = [
    entry({ card_id: 'cartao', category: 'Mercado', amount: 10_000 }),
    entry({ kind: 'income', card_id: 'cartao', category: 'Mercado', amount: 4_000 }),
  ]

  // Act
  const result = summary(entries)

  // Assert
  assert.equal(result.spent, 6_000)
  assert.equal(result.income, 0)
  assert.deepEqual(result.categories, [{ name: 'Mercado', amount: 6_000 }])
})

test('estorno no cartão: crédito de parcelamento não abate gasto e estorno total some da categoria', () => {
  // Arrange
  const credit = entry({
    kind: 'income',
    card_id: 'cartao',
    category: 'Outros',
    description: 'Crédito de parcelamento',
  })
  const purchase = entry({ card_id: 'cartao', category: 'Lazer', amount: 3_000 })
  const refund = entry({ kind: 'income', card_id: 'cartao', category: 'Lazer', amount: 3_000 })

  // Act
  const totals = categorySpending([purchase, refund], categorizedSpending)

  // Assert
  assert.equal(cardRefund(credit), false)
  assert.equal(summary([credit]).spent, 0)
  assert.equal(totals.has('Lazer'), false)
})
