import { test } from 'node:test'
import assert from 'node:assert/strict'
import { cashOrInstallments, hiddenMonthlyRate, presentValue, yearlyRate } from '../shared/rates.ts'

test('juros escondidos: 10x de R$ 300 contra R$ 2.700 à vista dá cerca de 1,963% ao mês', () => {
  // Arrange
  const cash = 270_000

  // Act
  const rate = hiddenMonthlyRate(cash, 30_000, 10)

  // Assert
  assert.ok(Math.abs(rate - 0.01963) < 0.00001, `taxa ${rate}`)
  assert.ok(Math.abs(presentValue(30_000, 10, rate) - cash) < 0.01)
  assert.ok(Math.abs(yearlyRate(rate) - 0.2624) < 0.001)
})

test('juros escondidos: sem desconto à vista, parcelar não custa nada a mais', () => {
  // Arrange
  const cash = 300_000

  // Act
  const result = cashOrInstallments(cash, 30_000, 10)

  // Assert
  assert.deepEqual(result, { monthlyRate: 0, yearlyRate: 0, savings: 0 })
})

test('juros escondidos: recupera a taxa de um parcelamento com juros declarados', () => {
  // Arrange
  const declared = 0.035
  const payment = (100_000 * declared) / (1 - Math.pow(1 + declared, -12))

  // Act
  const rate = hiddenMonthlyRate(100_000, payment, 12)

  // Assert
  assert.ok(Math.abs(rate - declared) < 1e-8)
})

test('juros escondidos: desconto grande e muitas parcelas continua convergindo', () => {
  // Arrange
  const cash = 50_000

  // Act
  const result = cashOrInstallments(cash, 10_000, 48)

  // Assert
  assert.ok(result.monthlyRate > 0.19 && result.monthlyRate < 0.21, `taxa ${result.monthlyRate}`)
  assert.equal(result.savings, 430_000)
})
