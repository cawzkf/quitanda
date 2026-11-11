import { test } from 'node:test'
import assert from 'node:assert/strict'
import { calculatePlan, calculateSummary, addMonths, manualCardBills } from '../shared/finance.ts'
import { cents } from '../src/lib/money.ts'
import { parseCsv } from '../src/lib/csv.ts'
import { parseNubankStatement, type PdfToken } from '../src/lib/import/nubank.ts'
import type { CreditCard, Entry, Bill, Settings, Snapshot, Wish } from '../shared/types.ts'
import {
  existingImportIdentities,
  identifyImportRows,
  importIdentity,
} from '../shared/importIdentity.ts'

test('importação: identidade ignora arquivo/categoria e preserva ocorrências iguais selecionadas', () => {
  const row = {
    date: '2026-10-18',
    kind: 'expense' as const,
    description: 'Mercado da praça',
    amount: 5000,
  }
  const rows = identifyImportRows([
    row,
    { ...row },
    { ...row, description: '  MERCADO   DA PRAÇA ' },
  ])
  assert.deepEqual(
    rows.map((row) => row.occurrence),
    [1, 2, 3],
  )
  assert.notEqual(importIdentity(rows[0], 1), importIdentity(rows[1], 2))
  assert.equal(
    importIdentity(row, 1),
    importIdentity({ ...row, description: 'MERCADO  DA PRAÇA' }, 1),
  )
  const corrected = { ...rows[1], kind: 'income' as const, category: 'Mercado' }
  assert.equal(importIdentity(corrected, corrected.occurrence), importIdentity(rows[1], 2))
  const legacy = existingImportIdentities([
    { ...row, id: 'a', created_at: '2026-10-18T12:00:00Z', import_key: 'old-file-a' },
    { ...row, id: 'b', created_at: '2026-10-18T13:00:00Z', import_key: 'old-file-b' },
  ])
  assert.deepEqual(
    legacy.map((row) => row.identity),
    rows.slice(0, 2).map((row) => importIdentity(row, row.occurrence)),
  )
})

test('bolsa e ajuda mensal: previsão de R$ 3.700 não antecipa saldo ou limite diário', () => {
  const anticipated: Entry = {
    id: 'future-scholarship',
    owner_id: 'u',
    owner_name: 'Bolsista',
    space_id: null,
    kind: 'income',
    description: 'Bolsa recebida',
    amount: 300000,
    date: '2026-10-30',
    category: 'Outros',
    created_at: '2026-10-19',
  }
  const settings: Settings = {
    budget: 200000,
    debt_budget: 0,
    opening_balance: 0,
    monthly_income: 370000,
    strategy: 'avalanche',
  }
  const before = calculateSummary([anticipated], [], settings, '2026-10', '2026-10-19')
  assert.equal(before.balance, 0)
  assert.equal(before.income, 0)
  assert.equal(before.dailyAllowance, 0)
  assert.equal(
    calculateSummary([anticipated], [], settings, '2026-10', '2026-10-30').balance,
    300000,
  )
  const help: Entry = {
    ...anticipated,
    id: 'help',
    description: 'Ajuda mensal recebida',
    amount: 70000,
    date: '2026-10-18',
  }
  assert.equal(
    calculateSummary([anticipated, help], [], settings, '2026-10', '2026-10-19').balance,
    70000,
  )
  assert.equal(
    calculateSummary([anticipated, help], [], settings, '2026-10', '2026-10-30').balance,
    370000,
  )
})

test(
  'PDF real opcional: reconcilia o extrato enviado e mantém recebimentos separados da previsão',
  { skip: !process.env.QUITANDA_PDF_FIXTURE },
  async () => {
    const { readFile } = await import('node:fs/promises')
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs')
    const task = getDocument({
      data: new Uint8Array(await readFile(process.env.QUITANDA_PDF_FIXTURE!)),
      useSystemFonts: true,
    })
    const doc = await task.promise
    try {
      const pages: PdfToken[][] = []
      for (let index = 1; index <= doc.numPages; index++) {
        const page = await doc.getPage(index)
        pages.push(
          (await page.getTextContent()).items.flatMap((item) =>
            'str' in item ? [{ text: item.str, x: item.transform[4], y: item.transform[5] }] : [],
          ),
        )
      }
      const parsed = parseNubankStatement(pages)
      const entries = parsed.map((entry, index) => ({
        ...entry,
        id: `pdf-${index}`,
        owner_id: 'qa',
        owner_name: 'Leitura QA',
        space_id: null,
        created_at: '2026-10-19',
      }))
      const summary = calculateSummary(
        entries,
        [],
        {
          budget: 200000,
          debt_budget: 0,
          opening_balance: 0,
          monthly_income: 300000,
          strategy: 'avalanche',
        },
        '2026-10',
        '2026-10-18',
      )
      assert.equal(entries.length, 13)
      assert.equal(summary.income, 95000)
      assert.equal(summary.spent, 52000)
      assert.equal(summary.balance, -289100)
      const reconciled = calculateSummary(
        entries,
        [],
        {
          budget: 200000,
          debt_budget: 0,
          opening_balance: 300100,
          monthly_income: 370000,
          strategy: 'avalanche',
        },
        '2026-10',
        '2026-10-18',
      )
      assert.equal(reconciled.balance, 11000)
    } finally {
      await task.destroy()
    }
  },
)

const settings: Settings = {
  budget: 200000,
  debt_budget: 50000,
  opening_balance: 500000,
  monthly_income: 350000,
  strategy: 'avalanche',
}
const card = (id: string, debt: number, rate = 0): CreditCard => ({
  id,
  debt,
  initial_debt: debt,
  monthly_rate: rate,
  name: id,
  owner_id: 'user',
  space_id: null,
  owner_name: 'User',
  last_four: '',
  credit_limit: debt,
  color: '#2e7d4f',
  due_day: 10,
})
const entry = (
  kind: 'income' | 'expense',
  amount: number,
  category = 'Mercado',
  date = '2026-10-01',
): Entry => ({
  id: crypto.randomUUID(),
  owner_id: 'user',
  space_id: null,
  owner_name: 'User',
  kind,
  amount,
  date,
  category,
  description: 'Registro',
  created_at: '2026-10-01T12:00:00Z',
})

test('centavos: aceita formatos brasileiros e ponto decimal sem perder precisão', () => {
  assert.equal(cents('1.234,56'), 123456)
  assert.equal(cents('150,00'), 15000)
  assert.equal(cents('10.50'), 1050)
  assert.equal(cents('1.000'), 100000)
  assert.equal(cents('-2,99'), -299)
  assert.throws(() => cents('valor inválido'))
  assert.throws(() => cents('1..000'))
  assert.throws(() => cents('1,234'))
})
test('plano sem juros: preserva centavos e encerra com parcela residual', () => {
  const plan = calculatePlan([card('a', 100001)], { ...settings, debt_budget: 40000 }, '2026-10')
  assert.deepEqual(
    plan.months.map((month) => month.payment),
    [40000, 40000, 20001],
  )
  assert.equal(plan.totalInterest, 0)
  assert.equal(plan.payoffDate, '2027-01')
  assert.equal(plan.feasible, true)
})
test('plano detecta orçamento incapaz de cobrir os juros', () => {
  const plan = calculatePlan(
    [card('a', 100000, 500)],
    { ...settings, debt_budget: 5000 },
    '2026-10',
  )
  assert.equal(plan.feasible, false)
  assert.equal(plan.payoffDate, null)
  assert.equal(plan.months.length, 0)
})
test('avalanche prioriza taxas e bola de neve prioriza saldo menor', () => {
  const cards = [card('pequeno', 50000, 100), card('caro', 150000, 500)]
  const avalanche = calculatePlan(cards, settings, '2026-10')
  const snowball = calculatePlan(cards, { ...settings, strategy: 'snowball' }, '2026-10')
  assert.equal(avalanche.order[0].id, 'caro')
  assert.equal(snowball.order[0].id, 'pequeno')
  assert.ok(avalanche.totalInterest < snowball.totalInterest)
  assert.equal(avalanche.months.at(-1)!.remaining, 0)
  assert.ok(
    avalanche.months.every((month) =>
      Object.values(month.balances).every((value) => Number.isSafeInteger(value) && value >= 0),
    ),
  )
})
test('progresso de quitação usa o saldo inicial e não produz NaN sem dívidas', () => {
  assert.equal(calculatePlan([], settings, '2026-10').paidRatio, 0)
  assert.equal(
    calculatePlan([{ ...card('a', 50000), initial_debt: 100000 }], settings, '2026-10').paidRatio,
    0.5,
  )
  assert.equal(addMonths('2026-12', 2), '2027-02')
})
test('reserva de dívidas desconta pagamentos já registrados sem duplicar despesas de consumo', () => {
  const entries = [
    entry('expense', 30000, 'Dívidas'),
    entry('expense', 20000),
    entry('income', 100000, 'Salário'),
  ]
  const bill: Bill = {
    id: 'bill',
    owner_id: 'user',
    space_id: null,
    owner_name: 'User',
    description: 'Conta',
    category: 'Moradia',
    amount: 50000,
    due_date: '2026-10-25',
    paid_entry_id: null,
  }
  const result = calculateSummary(entries, [bill], settings, '2026-10', '2026-10-20')
  assert.equal(result.balance, 550000)
  assert.equal(result.spent, 20000)
  assert.equal(result.reserved, 50000)
  assert.equal(result.available, 480000)
  assert.equal(result.dailyAllowance, 15000)
  assert.equal(result.daysRemaining, 12)
  assert.equal(result.categories.length, 1)
})
test('saldo diário não fica negativo e registros futuros não aumentam saldo atual', () => {
  const result = calculateSummary(
    [entry('income', 1000000, 'Salário', '2026-11-01')],
    [],
    { ...settings, opening_balance: -10000 },
    '2026-10',
    '2026-10-31',
  )
  assert.equal(result.balance, -10000)
  assert.equal(result.dailyAllowance, 0)
  assert.equal(result.daysRemaining, 1)
})
test('CSV preserva linhas idênticas distintas e suporta campos com aspas/separadores', () => {
  const rows = parseCsv(
    'data;descricao;valor;categoria\n01/10/2026;"Mercado; bairro";-15,50;Mercado\n01/10/2026;"Mercado; bairro";-15,50;Mercado\n02/10/2026;"Livro ""novo""";-40,00;Educação',
  )
  assert.equal(rows.length, 3)
  assert.equal(rows[0].description, 'Mercado; bairro')
  assert.equal(rows[0].amount, 1550)
  assert.equal(rows[0].kind, 'expense')
  assert.notEqual(rows[0].sourceKey, rows[1].sourceKey)
  assert.equal(rows[2].description, 'Livro "novo"')
})
test('CSV rejeita data impossível, categoria desconhecida e aspas abertas', () => {
  assert.throws(() => parseCsv('data;descricao;valor\n31/02/2026;Teste;10,00'))
  assert.throws(() =>
    parseCsv('data;descricao;valor;categoria\n01/10/2026;Teste;10,00;Categoria inválida'),
  )
  assert.throws(() => parseCsv('data;descricao;valor\n01/10/2026;"Teste;10,00'))
})

test('adaptador Nubank mantém data entre páginas e confere totais antes de liberar linhas', () => {
  const token = (text: string, x: number, y: number): PdfToken => ({ text, x, y })
  const first = [
    token('Nu Pagamentos', 57, 780),
    token('Total de entradas', 338, 650),
    token('1.500,00', 498, 650),
    token('03 OUT 2026', 58, 600),
    token('Total de entradas', 120, 600),
    token('1.500,00', 498, 600),
    token('Transferência recebida pelo Pix', 120, 580),
    token('Pessoa de teste', 262, 580),
    token('1.000,00', 498, 580),
  ]
  const second = [
    token('Transferência recebida pelo Pix', 120, 700),
    token('Outra pessoa de teste', 262, 700),
    token('500,00', 498, 700),
  ]
  const rows = parseNubankStatement([first, second])
  assert.equal(rows.length, 2)
  assert.equal(rows[1].date, '2026-10-03')
  assert.equal(rows[1].amount, 50000)
  assert.equal(rows[0].kind, 'income')
  assert.throws(() => parseNubankStatement([first]), /totais diários/)
})
test('adaptador Nubank recusa formato desconhecido e totais globais divergentes', () => {
  assert.throws(
    () => parseNubankStatement([[{ text: 'Outro banco', x: 10, y: 10 }]]),
    /não foi reconhecido/,
  )
  const tokens = [
    { text: 'Nubank', x: 57, y: 780 },
    { text: 'Total de saídas', x: 338, y: 650 },
    { text: '200,00', x: 498, y: 650 },
    { text: '03 OUT 2026', x: 58, y: 600 },
    { text: 'Total de saídas', x: 120, y: 600 },
    { text: '100,00', x: 498, y: 600 },
    { text: 'Pagamento de fatura', x: 120, y: 580 },
    { text: '100,00', x: 498, y: 580 },
  ]
  assert.throws(() => parseNubankStatement([tokens]), /totais do período/)
})

test('manual card purchases after the closing day go to the next bill', () => {
  // Arrange
  const card = { debt: 100000, due_day: 10, closing_day: 3 }
  const purchases = [
    { date: '2026-11-02', amount: 5000 },
    { date: '2026-11-05', amount: 16345 },
  ]

  // Act
  const bills = manualCardBills(card, purchases, '2026-11-09')

  // Assert
  assert.deepEqual(bills, [
    { month: '2026-11', amount: 83655 },
    { month: '2026-12', amount: 16345 },
  ])
})

test('a purchase after the previous closing goes to the bill still open', () => {
  // Arrange
  const card = { debt: 50000, due_day: 5, closing_day: 28 }

  // Act
  const bills = manualCardBills(card, [{ date: '2026-11-09', amount: 2000 }], '2026-11-09')

  // Assert
  assert.deepEqual(bills, [
    { month: '2026-11', amount: 48000 },
    { month: '2026-12', amount: 2000 },
  ])
})

test('desejos: sobra desconta a reserva de dívidas e o mês atual termina sem o orçamento restante', async () => {
  // Arrange
  const { evaluateWish } = await import('../shared/projection.ts')
  const data = {
    month: '2026-11',
    settings: { monthly_income: 390000, budget: 80000, debt_budget: 250000 },
    summary: {
      balance: 50186,
      available: 50186,
      spent: 30000,
      projectedSpending: 0,
      income: 390000,
    },
    plan: { months: [{ payment: 250000 }], feasible: false },
    cards: [],
  } as unknown as Snapshot
  const wish = {
    price: 180000,
    installments: 10,
    monthly_rate: 0,
    card_id: null,
    target_date: '2026-11-25',
  } as unknown as Wish

  // Act
  const verdict = evaluateWish(data, wish)

  // Assert
  assert.equal(verdict.surplus, 60000)
  assert.equal(verdict.tightest.month, '2026-11')
  assert.equal(verdict.tightest.balance, 186)
  assert.equal(verdict.total, 180000)
})

test('projeção: orçamento estourado usa o ritmo atual só no mês corrente', async () => {
  // Arrange
  const { currentMonthSpending, plannedSpending, monthEndBalance } =
    await import('../shared/projection.ts')
  const data = {
    settings: { budget: 90000, monthly_income: 340000 },
    summary: { spent: 123606, projectedSpending: 370818, available: 50186, income: 174663 },
  } as unknown as Snapshot

  // Act
  const current = currentMonthSpending(data)
  const planned = plannedSpending(data)
  const monthEnd = monthEndBalance(data)

  // Assert
  assert.equal(current, 370818)
  assert.equal(planned, 90000)
  assert.equal(monthEnd, 50186 + (340000 - 174663) - (370818 - 123606))
})

test('desejos: mês já negativo sem o desejo não vira "não cabe" por culpa dele', async () => {
  // Arrange
  const { evaluateWish } = await import('../shared/projection.ts')
  const data = {
    month: '2026-11',
    settings: { monthly_income: 340000, budget: 90000, debt_budget: 0 },
    summary: { available: 0, spent: 50000, projectedSpending: 0, income: 340000 },
    plan: { months: [], feasible: true },
    cards: [],
  } as unknown as Snapshot
  const wish = {
    price: 1,
    installments: 10,
    monthly_rate: 0,
    card_id: null,
    target_date: '2026-11-10',
  } as unknown as Wish

  // Act
  const verdict = evaluateWish(data, wish)

  // Assert
  assert.equal(verdict.deficit, -40000)
  assert.equal(verdict.tightest.balance, -40000)
  assert.notEqual(verdict.status, 'no')
})

test('ritmo: gasto pontual conta no mês uma vez e não é projetado pelos outros dias', () => {
  // Arrange
  const routine = entry('expense', 10_000, 'Mercado', '2026-10-05')
  const course = { ...entry('expense', 90_000, 'Educação', '2026-10-05'), one_off: 1 }

  // Act
  const summary = calculateSummary([routine, course], [], settings, '2026-10', '2026-10-10')

  // Assert
  assert.equal(summary.spent, 100_000)
  assert.equal(summary.projectedSpending, Math.round((10_000 / 10) * 31) + 90_000)
})

test('movimentação interna: Pix no crédito não conta como receita nem como gasto', () => {
  // Arrange
  const credit = entry('income', 80_000, 'Movimentação interna', '2026-10-02')
  const transfer = entry('expense', 80_000, 'Movimentação interna', '2026-10-02')
  const installment = entry('expense', 12_274, 'Educação', '2026-10-02')

  // Act
  const summary = calculateSummary(
    [credit, transfer, installment],
    [],
    settings,
    '2026-10',
    '2026-10-10',
  )

  // Assert
  assert.equal(summary.income, 0)
  assert.equal(summary.spent, 12_274)
})
