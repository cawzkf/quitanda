import { test } from 'node:test'
import assert from 'node:assert/strict'
import { findBoleto, parseBoleto } from '../shared/boleto.ts'

/** Independent FEBRABAN builders, written apart from the parser on purpose. */
function luhn(digits: string) {
  const sum = [...digits]
    .reverse()
    .map((digit, index) => Number(digit) * (index % 2 ? 1 : 2))
    .reduce((total, product) => total + Math.floor(product / 10) + (product % 10), 0)
  return String((10 - (sum % 10)) % 10)
}
function bankLine(bank: string, factor: number, amount: number, free: string) {
  const body = `${bank}9${String(factor).padStart(4, '0')}${String(amount).padStart(10, '0')}${free}`
  const weights = [...body]
    .reverse()
    .map((digit, index) => Number(digit) * [2, 3, 4, 5, 6, 7, 8, 9][index % 8])
  const remainder = weights.reduce((total, value) => total + value, 0) % 11
  const raw = 11 - remainder
  const dv = raw >= 10 ? '1' : String(raw)
  const barcode = body.slice(0, 4) + dv + body.slice(4)
  const field1 = barcode.slice(0, 4) + barcode.slice(19, 24)
  const field2 = barcode.slice(24, 34)
  const field3 = barcode.slice(34, 44)
  return {
    barcode,
    line: `${field1.slice(0, 5)}.${field1.slice(5)}${luhn(field1)} ${field2.slice(0, 5)}.${field2.slice(5)}${luhn(field2)} ${field3.slice(0, 5)}.${field3.slice(5)}${luhn(field3)} ${dv} ${barcode.slice(5, 19)}`,
  }
}
const factorFor = (date: string) =>
  1000 +
  Math.round((Date.parse(`${date}T12:00:00Z`) - Date.parse('2025-02-22T12:00:00Z')) / 86_400_000)

test('boleto bancário: linha digitável e código de barras trazem valor e vencimento', () => {
  // Arrange
  const { line, barcode } = bankLine(
    '237',
    factorFor('2026-12-10'),
    52_000,
    '1234567890123456789012345',
  )

  // Act
  const fromLine = parseBoleto(line, '2026-11-09')
  const fromBarcode = parseBoleto(barcode, '2026-11-09')

  // Assert
  assert.deepEqual(fromLine, { barcode, amount: 52_000, dueDate: '2026-12-10' })
  assert.deepEqual(fromBarcode, fromLine)
})

test('boleto bancário: fator antigo continua válido perto de 2025', () => {
  // Arrange
  const { line } = bankLine('001', 9_000, 29_211, '0000000000000000000000001')

  // Act
  const boleto = parseBoleto(line, '2022-07-01')

  // Assert
  assert.equal(
    boleto?.dueDate,
    new Date(Date.parse('1997-10-07T12:00:00Z') + 9_000 * 86_400_000).toISOString().slice(0, 10),
  )
})

test('boleto: dígito errado, tamanho errado e valor zerado', () => {
  // Arrange
  const { line } = bankLine('341', factorFor('2026-11-05'), 0, '9999999999999999999999999')
  const digits = line.replace(/\D/g, '')
  const broken = digits.slice(0, 40) + ((Number(digits[40]) + 1) % 10) + digits.slice(41)

  // Act
  const zero = parseBoleto(line, '2026-11-09')

  // Assert
  assert.equal(parseBoleto(broken, '2026-11-09'), null)
  assert.equal(parseBoleto('123', '2026-11-09'), null)
  assert.equal(zero?.amount, null)
  assert.equal(zero?.dueDate, '2026-11-05')
})

test('boleto de convênio: valor sem vencimento, com dígitos por bloco', () => {
  // Arrange
  const body = '81600000012345000120261109'.padEnd(43, '0')
  const general = luhn(body)
  const barcode = body.slice(0, 3) + general + body.slice(3)
  const line = [0, 11, 22, 33]
    .map((start) => barcode.slice(start, start + 11))
    .map((block) => `${block}-${luhn(block)}`)
    .join(' ')

  // Act
  const boleto = parseBoleto(line, '2026-11-09')

  // Assert
  assert.equal(boleto?.barcode, barcode)
  assert.equal(boleto?.amount, 12_345)
  assert.equal(boleto?.dueDate, null)
})

test('PDF: acha a linha digitável no meio do texto e ignora outros números', () => {
  // Arrange
  const { line, barcode } = bankLine(
    '104',
    factorFor('2026-11-10'),
    52_000,
    '5555555555555555555555555',
  )
  const text = `Beneficiário FACULDADE TESTE LTDA\nCNPJ 12.345.678/0001-90\nNosso número 000123456789\n${line}\nPagável em qualquer banco`

  // Act
  const boleto = findBoleto(text, '2026-11-09')

  // Assert
  assert.equal(boleto?.barcode, barcode)
  assert.equal(boleto?.amount, 52_000)
})
