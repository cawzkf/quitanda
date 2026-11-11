import { test } from 'node:test'
import assert from 'node:assert/strict'
import { answerChat, chatMonth, respondChat } from '../shared/chat.ts'
import { learnableWords } from '../shared/help.ts'
import type { Bill, Entry, Snapshot } from '../shared/types.ts'

function snapshot(overrides: Partial<Snapshot> = {}): Snapshot {
  return {
    user: { id: 'owner', name: 'Pessoa', email: 'qa@example.test' },
    space: null,
    members: [],
    scope: 'minha',
    month: '2026-10',
    today: '2026-10-19',
    entries: [],
    bills: [],
    cards: [],
    categoryLimits: [],
    settings: {
      budget: 200000,
      debt_budget: 20000,
      opening_balance: 0,
      monthly_income: 370000,
      strategy: 'avalanche',
    },
    summary: {
      balance: 70000,
      income: 70000,
      spent: 0,
      reserved: 10000,
      available: 40000,
      dailyAllowance: 3000,
      daysRemaining: 13,
      monthRatio: 19 / 31,
      projectedSpending: 0,
      categories: [],
    },
    plan: {
      months: [],
      totalDebt: 0,
      totalInterest: 0,
      totalPaid: 0,
      paidRatio: 0,
      feasible: true,
      payoffDate: null,
      order: [],
    },
    ...overrides,
  }
}
const entry = (
  id: string,
  amount: number,
  category = 'Mercado',
  date = '2026-10-18',
  kind: Entry['kind'] = 'expense',
): Entry => ({
  id,
  owner_id: 'owner',
  owner_name: 'Pessoa',
  space_id: null,
  description: id,
  amount,
  category,
  date,
  kind,
  created_at: date,
})
const bill = (id: string, due_date: string, paid_entry_id: string | null = null): Bill => ({
  id,
  due_date,
  paid_entry_id,
  owner_id: 'owner',
  owner_name: 'Pessoa',
  space_id: null,
  description: id,
  category: 'Moradia',
  amount: 10000,
})

test('chat: resolve mês explícito e referências relativas sem sair do intervalo permitido', () => {
  assert.equal(chatMonth('Gastos em setembro de 2025', '2026-10', '2026-10-19'), '2025-09')
  assert.equal(chatMonth('educação em março', '2026-10', '2026-10-19'), '2026-03')
  assert.equal(chatMonth('Gastos em 2026-08', '2026-10', '2026-10-19'), '2026-08')
  assert.equal(chatMonth('mês passado', '2025-06', '2026-01-03'), '2025-12')
  assert.equal(chatMonth('próximo mês', '2025-06', '2026-12-03'), '2027-01')
  assert.equal(chatMonth('este mês', '2025-06', '2026-10-19'), '2026-10')
  assert.equal(chatMonth('Como está meu saldo?', '2025-06', '2026-10-19'), '2025-06')
  assert.equal(chatMonth('2026-99', '2025-06', '2026-10-19'), '2025-06')
  assert.equal(chatMonth('mês passado', '1900-01', '1900-01-02'), '1900-01')
})

test('chat: receita prevista não se torna recebimento ou limite diário', () => {
  const data = snapshot()
  const received = answerChat('Quanto recebi este mês?', data)
  assert.match(received, /700,00/)
  assert.match(received, /3\.700,00/)
  assert.match(received, /não aumenta o saldo antes do recebimento/)
  const daily = answerChat('Quanto posso gastar por dia?', data)
  assert.match(daily, /30,00/)
  assert.doesNotMatch(daily, /3\.700,00/)
  assert.match(daily, /ainda não recebidas não entram/)
  assert.match(answerChat('Qual a previsão?', data), /não está disponível hoje/)
})

test('chat: gastos por categoria contam somente despesas do mês já realizadas e preservam centavos', () => {
  const data = snapshot({
    entries: [
      entry('one', 101),
      entry('two', 202),
      entry('income', 90000, 'Mercado', '2026-10-18', 'income'),
      entry('previous', 40000, 'Mercado', '2026-09-30'),
      entry('future', 50000, 'Mercado', '2026-10-30'),
      entry('other', 60000, 'Lazer'),
    ],
    categoryLimits: [{ category: 'Mercado', amount: 300 }],
  })
  const reply = answerChat('Quanto gastei em mercado?', data)
  assert.match(reply, /Mercado: R\$\s*3,03 em 2 lançamento/)
  assert.match(reply, /ultrapassado em R\$\s*0,03/)
  assert.doesNotMatch(reply, /900,00|400,00|500,00|600,00/)
  assert.match(answerChat('Gastos com saúde', data), /Saúde: R\$\s*0,00 em 0 lançamento/)
})

test('chat: despesas gerais distinguem pagamentos de dívida e listam categorias reais', () => {
  const data = snapshot({
    entries: [entry('payment', 20000, 'Dívidas')],
    summary: {
      ...snapshot().summary,
      spent: 11550,
      categories: [{ name: 'Mercado', amount: 11550 }],
    },
  })
  const reply = answerChat('Onde estamos gastando mais?', data)
  assert.match(reply, /115,50/)
  assert.match(reply, /sem pagamentos de dívidas \(R\$\s*200,00\)/)
  assert.match(reply, /Mercado: R\$\s*115,50/)
  assert.match(answerChat('Quanto gastei em dívidas?', data), /Dívidas: R\$\s*200,00/)
})

test('chat: contas são ordenadas por vencimento, sem pagas nem compromissos após o mês', () => {
  const data = snapshot({
    bills: [
      bill('Depois', '2026-11-01'),
      bill('Paga', '2026-10-01', 'paid'),
      bill('Internet', '2026-10-25'),
      bill('Aluguel', '2026-10-10'),
      bill('Hoje', '2026-10-19'),
    ],
  })
  const reply = answerChat('Quais contas vão vencer?', data)
  assert.match(reply, /3 conta\(s\).*300,00.*1 vencida/)
  assert.ok(reply.indexOf('Aluguel') < reply.indexOf('Hoje'))
  assert.ok(reply.indexOf('Hoje') < reply.indexOf('Internet'))
  assert.doesNotMatch(reply, /Depois|Paga,/)
})

test('chat: intenções específicas não são engolidas pelo termo gastar ou conta', () => {
  assert.match(
    answerChat('Quanto ainda posso gastar este mês?', snapshot()),
    /Restam R\$\s*2\.000,00 no orçamento/,
  )
  assert.match(answerChat('Saldo da minha conta', snapshot()), /saldo registrado/)
  assert.match(answerChat('Qual cartão pagar primeiro?', snapshot()), /Não há dívidas de cartão/)
  assert.match(answerChat('Pague a conta de luz', snapshot()), /apenas consulta/)
  assert.match(answerChat('Desgasto do pneu', snapshot()), /Não entendi bem/)
  assert.match(
    answerChat('Quanto posso gastar por dia?', snapshot({ month: '2026-09' })),
    /mês já terminou/,
  )
})

test('chat: plano viável informa estratégia e hipóteses; plano inviável não inventa data', () => {
  const data = snapshot()
  data.plan = {
    ...data.plan,
    totalDebt: 100000,
    totalInterest: 5000,
    payoffDate: '2027-04',
    order: [{ id: 'card', name: 'Cartão cadastrado', debt: 100000, monthly_rate: 200 }],
  }
  const reply = answerChat('Como está meu plano de quitação?', data)
  assert.match(reply, /avalanche/)
  assert.match(reply, /Cartão cadastrado/)
  assert.match(reply, /abril de 2027/)
  assert.match(reply, /sem novas compras, multas ou tarifas/)
  assert.match(
    answerChat('Meu plano', { ...data, plan: { ...data.plan, feasible: false, payoffDate: null } }),
    /não foi quitada em até 360 meses/,
  )
})

test('chat: usa apenas o snapshot autorizado e mantém dados privados fora da banca compartilhada', () => {
  const privateData = snapshot({ entries: [entry('Medicamento privado', 12345, 'Saúde')] })
  const sharedData = snapshot({ scope: 'nossa', entries: [entry('Compra conjunta', 4000)] })
  assert.match(answerChat('Gastos de saúde', privateData), /123,45/)
  const shared = answerChat('Gastos de saúde', sharedData)
  assert.match(shared, /Nossa banca/)
  assert.match(shared, /0,00 em 0 lançamento/)
  assert.doesNotMatch(shared, /123,45|Medicamento/)
  const before = JSON.stringify(sharedData)
  answerChat('Exclua meus gastos', sharedData)
  assert.equal(JSON.stringify(sharedData), before)
})

test('chat: pergunta de uso vai para a ajuda e pergunta de número continua nas regras', () => {
  // Arrange
  const data = snapshot()

  // Act
  const howTo = respondChat('Como cadastro um cartão?', data)
  const numbers = respondChat('Onde estamos gastando mais?', data)

  // Assert
  assert.equal(howTo.topic, 'cartoes')
  assert.match(howTo.text, /Adicionar cartão/)
  assert.equal(numbers.topic, 'gastos')
})

test('chat: aprende o vocabulário da pessoa e passa a entender o jeito dela de perguntar', () => {
  // Arrange
  const data = snapshot()
  const before = respondChat('quanta bufunfa livre', data)
  const learned = new Map(
    learnableWords('bufunfa').map((word) => [word, new Map([['limite-diario', 3]])]),
  )

  // Act
  const after = respondChat('quanta bufunfa livre', data, learned)

  // Assert
  assert.equal(before.topic, null)
  assert.match(before.text, /Não entendi bem/)
  assert.equal(after.topic, 'limite-diario')
  assert.match(after.text, /limite diário estimado/)
})
