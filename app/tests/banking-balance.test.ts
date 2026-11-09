import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculateSummary, debtDueIn } from '../shared/finance.ts'
import type { CreditCard, Entry, Settings } from '../shared/types.ts'

const settings: Settings = {
  budget: 100_000,
  debt_budget: 0,
  opening_balance: 1_000_000,
  manual_opening_balance: 5_000,
  monthly_income: 300_000,
  strategy: 'avalanche',
}
function entry(id: string, amount: number, kind: Entry['kind'], bank = false): Entry {
  return {
    id,
    owner_id: 'owner',
    owner_name: 'Pessoa',
    space_id: null,
    kind,
    description: 'Lançamento',
    category: 'Outros',
    amount,
    date: '2026-10-18',
    created_at: '2026-10-18T12:00:00Z',
    bank_account_id: bank ? 'bank-account' : null,
  }
}

test('saldo bancário: saldo atual substitui base antiga e não soma novamente o extrato', () => {
  const entries = [
    entry('bank-income', 100_000, 'income', true),
    entry('bank-expense', 20_000, 'expense', true),
    entry('cash-expense', 3_000, 'expense'),
  ]
  const summary = calculateSummary(entries, [], settings, '2026-10', '2026-10-19', 90_000)
  assert.equal(summary.balance, 92_000)
  assert.equal(summary.income, 100_000)
  assert.equal(summary.spent, 23_000)
  assert.equal(summary.projection[0].balance, 292_000)
})

test('saldo bancário zero e cheque especial não recuperam saldo inicial antigo', () => {
  const zero = calculateSummary([], [], settings, '2026-10', '2026-10-19', 0)
  assert.equal(zero.balance, 5_000)
  const overdraft = calculateSummary([], [], settings, '2026-10', '2026-10-19', -20_000)
  assert.equal(overdraft.balance, -15_000)
  assert.equal(overdraft.dailyAllowance, 0)
})

test('sem saldo bancário: importação manual mantém fórmula original e ignora base separada', () => {
  const result = calculateSummary(
    [entry('manual-income', 100_000, 'income'), entry('manual-expense', 20_000, 'expense')],
    [],
    settings,
    '2026-10',
    '2026-10-19',
  )
  assert.equal(result.balance, 1_080_000)
})

test('parcelas a partir da 2ª ficam fora do orçamento e do pagamento de dívida do mês', () => {
  // Arrange
  const purchase = { ...entry('first', 10_000, 'expense', true), installment: '1/3' }
  const later = { ...entry('later', 20_000, 'expense', true), installment: '2/3' }
  const billInstallment = {
    ...entry('bill', 30_000, 'expense', true),
    category: 'Dívidas',
    installment: '2/3',
  }

  // Act
  const summary = calculateSummary(
    [purchase, later, billInstallment],
    [],
    { ...settings, debt_budget: 50_000 },
    '2026-10',
    '2026-10-19',
    100_000,
  )

  // Assert
  assert.equal(summary.spent, 10_000)
  assert.deepEqual(summary.categories, [{ name: 'Outros', amount: 10_000 }])
  assert.equal(summary.available, 100_000 + 5_000 - 50_000)
})

test('reserva para dívidas só pesa no mês em que a fatura do cartão conectado vence', () => {
  // Arrange
  const card = (bills: CreditCard['bills']): CreditCard => ({
    id: 'card',
    owner_id: 'owner',
    space_id: null,
    owner_name: 'Pessoa',
    name: 'Cartão',
    last_four: '',
    credit_limit: 0,
    debt: 500_000,
    initial_debt: 500_000,
    monthly_rate: 0,
    due_day: 15,
    color: '',
    bills,
  })
  const withDebt = { ...settings, budget: 0, debt_budget: 200_000 }
  const linked = card([{ month: '2026-12', amount: 200_000 }])
  const summary = (month: string, today: string) =>
    calculateSummary([], [], withDebt, month, today, 300_000, undefined, debtDueIn([linked], month))

  // Act
  const november = summary('2026-11', '2026-11-09')
  const december = summary('2026-12', '2026-12-01')

  // Assert
  assert.equal(november.available, 305_000)
  assert.equal(december.available, 105_000)
  assert.equal(debtDueIn([card(null)], '2026-11'), true)
  assert.equal(debtDueIn([], '2026-11'), true)
})
