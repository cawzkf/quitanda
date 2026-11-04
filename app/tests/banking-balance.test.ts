import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculateSummary } from '../shared/finance.ts'
import type { Entry, Settings } from '../shared/types.ts'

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
