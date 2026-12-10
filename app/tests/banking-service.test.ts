import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { importIdentity } from '../shared/importIdentity.ts'
import { PluggyClient } from '../worker/banking/pluggy.ts'
import type { Env } from '../worker/http.ts'
import { createD1 } from '../node/d1.ts'

// Production uses bundler resolution. Node's native TypeScript runner needs the extension.
registerHooks({
  resolve(specifier, context, nextResolve) {
    try {
      return nextResolve(specifier, context)
    } catch (error) {
      if (specifier.startsWith('.') && !/\.[a-z]+$/i.test(specifier))
        return nextResolve(`${specifier}.ts`, context)
      throw error
    }
  },
})
const { categoryFor, checkItem, normalizeTransaction, ownedConnection, syncConnection } =
  await import('../worker/banking/service.ts')
const { D1FinanceRepository } = await import('../worker/repositories/D1FinanceRepository.ts')
const { todayInManaus } = await import('../shared/finance.ts')
const { bankingRoutes, bankingWebhook } = await import('../worker/routes/banking.ts')

test('conexão: Sandbox aceita fluxos fictícios e produção continua exigindo Open Finance regulado', () => {
  const item = {
    id: 'test-item',
    clientUserId: 'alice',
    status: 'UPDATED',
    executionStatus: 'SUCCESS',
    connector: { id: 1, name: 'Teste', isSandbox: true, isOpenFinance: false },
  }
  const testing = { PLUGGY_SANDBOX: 'true' } as Env
  const live = { PLUGGY_SANDBOX: 'false' } as Env
  assert.doesNotThrow(() => checkItem(item, 'alice', testing))
  assert.throws(() => checkItem(item, 'bob', testing), { status: 403 })
  assert.throws(() => checkItem(item, 'alice', live), { status: 400 })
  const real = { ...item, connector: { ...item.connector, isSandbox: false, isOpenFinance: true } }
  assert.doesNotThrow(() => checkItem(real, 'alice', live))
  assert.throws(() => checkItem(real, 'alice', testing), { status: 400 })
  const meuPluggy = {
    ...item,
    connector: { id: 200, name: 'MeuPluggy', isSandbox: false, isOpenFinance: false },
  }
  assert.doesNotThrow(() => checkItem(meuPluggy, 'alice', testing))
  assert.throws(
    () => checkItem(meuPluggy, 'alice', { PLUGGY_SANDBOX: 'false', QUITANDA_DEMO: 'true' } as Env),
    { status: 400 },
  )
  assert.doesNotThrow(() => checkItem(item, 'alice', { QUITANDA_DEMO: 'true' } as Env))
  assert.throws(
    () =>
      checkItem({ ...real, connector: { ...real.connector, isOpenFinance: false } }, 'alice', live),
    { status: 400 },
  )
})

test('categoria: Pluggy vira categoria do app; dívida e transferência têm prioridade', () => {
  // Arrange
  const expense = (providerCategory: string, description = 'Compra') => ({
    kind: 'expense',
    description,
    providerCategory,
  })
  const expected: [string, string][] = [
    ['Taxi and ride-hailing', 'Transporte'],
    ['Eating out', 'Restaurantes'],
    ['Food delivery', 'Restaurantes'],
    ['Education', 'Educação'],
    ['Pharmacy', 'Saúde'],
    ['Hospital clinics and labs', 'Saúde'],
    ['Wellness and fitness', 'Saúde'],
    ['Music streaming', 'Assinaturas'],
    ['Digital services', 'Assinaturas'],
    ['Internet', 'Moradia'],
    ['Sports goods', 'Lazer'],
    ['Shopping', 'Outros'],
    ['Business services', 'Outros'],
    ['Tax on financial operations', 'Outros'],
    ['Credit card payment', 'Dívidas'],
    ['Transfers', 'Sem categoria'],
    ['Same person transfer', 'Sem categoria'],
    ['Investments', 'Investimentos'],
  ]

  // Act
  const actual = expected.map(([provider]) => [provider, categoryFor(expense(provider), false)])

  // Assert
  assert.deepEqual(actual, expected)
  assert.equal(categoryFor(expense('Shopping', 'Parcelamento de Fatura'), true), 'Dívidas')
  assert.equal(
    categoryFor({ kind: 'income', description: 'Pix', providerCategory: 'Eating out' }, false),
    'Sem categoria',
  )
  assert.equal(categoryFor({ kind: 'expense', description: 'Sem dado' }, false), 'Sem categoria')
  assert.equal(
    categoryFor(
      { kind: 'income', description: 'Resgate RDB', providerCategory: 'Transfers' },
      false,
    ),
    'Investimentos',
  )
})

/** Real SQLite executes the production migrations and SQL; this adapts only D1's async API. */
function database() {
  const sqlite = new DatabaseSync(':memory:')
  let queries = 0
  const migrations = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'))
  const db = createD1(sqlite, () => queries++)
  sqlite.exec(
    "INSERT INTO users(id,email,name,password_hash) VALUES ('alice','alice@test.invalid','Alice','test-only'),('bob','bob@test.invalid','Bob','test-only')",
  )
  sqlite.exec(
    "INSERT INTO spaces(id,owner_id,name) VALUES ('home','alice','Banca'); INSERT INTO members(space_id,user_id,role) VALUES ('home','alice','owner'),('home','bob','member')",
  )
  return { sqlite, db, queryCount: () => queries }
}

test('sincronização: dono validado, PDF adotado sem repetir, categoria preservada e banca compartilhada isolada', async (t) => {
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const itemId = 'test-item'
  const accountId = 'test-account'
  const date = todayInManaus()
  const pdf = { date, kind: 'expense' as const, amount: 1_000, description: 'Mercado' }
  sqlite
    .prepare(
      "INSERT INTO entries(id,owner_id,kind,description,category,amount,date,import_key,import_identity) VALUES ('pdf','alice','income','Mercado','Saúde',1000,?,'pdf-original',?)",
    )
    .run(date, importIdentity(pdf, 1))
  sqlite
    .prepare(
      "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('connection','alice',?,'Banco teste','UPDATED')",
    )
    .run(itemId)
  const env = {
    DB: db,
    PLUGGY_CLIENT_ID: crypto.randomUUID(),
    PLUGGY_CLIENT_SECRET: 'test-secret',
    PLUGGY_SANDBOX: 'true',
  } as Env
  const item = {
    id: itemId,
    clientUserId: 'alice',
    status: 'UPDATED',
    executionStatus: 'SUCCESS',
    connector: { id: 1, name: 'Banco teste', isOpenFinance: true, isSandbox: true },
  }
  let failTransactions = false
  let accountAvailable = true
  const fetcher: typeof fetch = async (input) => {
    const url = new URL(String(input))
    assert.equal(url.origin, 'https://api.pluggy.ai')
    if (url.pathname === '/auth') return Response.json({ apiKey: 'test-key' })
    if (url.pathname === `/items/${itemId}`) return Response.json(item)
    if (url.pathname === '/connectors/1') return Response.json(item.connector)
    if (url.pathname === '/accounts')
      return Response.json({
        results: accountAvailable
          ? [
              {
                id: accountId,
                itemId,
                name: 'Conta',
                type: 'BANK',
                balance: 500.5,
                currencyCode: 'BRL',
                number: '123456789',
              },
            ]
          : [],
        totalPages: 1,
      })
    if (url.pathname === '/v2/transactions') {
      if (failTransactions) return new Response('secret upstream body', { status: 500 })
      return Response.json({
        results: [
          {
            id: 'purchase',
            providerId: 'stable-purchase',
            accountId,
            description: 'Mercado',
            date: `${date}T00:00:00Z`,
            type: 'DEBIT',
            status: 'POSTED',
            amount: -10,
            currencyCode: 'BRL',
          },
          {
            id: 'income',
            providerId: 'stable-income',
            accountId,
            description: 'Recebimento',
            date: `${date}T00:00:00Z`,
            type: 'CREDIT',
            status: 'POSTED',
            amount: 1500,
            currencyCode: 'BRL',
          },
          {
            id: 'pending',
            accountId,
            description: 'Agendado',
            date: `${date}T00:00:00Z`,
            type: 'DEBIT',
            status: 'PENDING',
            amount: -999,
            currencyCode: 'BRL',
          },
          {
            id: 'foreign',
            accountId,
            description: 'Moeda estrangeira',
            date: `${date}T00:00:00Z`,
            type: 'DEBIT',
            status: 'POSTED',
            amount: -999,
            currencyCode: 'USD',
          },
        ],
        next: null,
      })
    }
    throw new Error(`Unexpected test path: ${url.pathname}`)
  }
  const client = new PluggyClient({ clientId: 'test-client', clientSecret: 'test-secret' }, fetcher)
  await assert.rejects(() => ownedConnection(db, 'connection', 'bob'), { status: 404 })
  assert.throws(() => checkItem(item, 'bob', env), { status: 403 })
  const connection = await ownedConnection(db, 'connection', 'alice')
  await syncConnection(env, connection, client)
  await syncConnection(env, connection, client)
  const rows = sqlite.prepare('SELECT * FROM entries ORDER BY id').all() as Record<
    string,
    unknown
  >[]
  assert.equal(rows.length, 2)
  const adopted = rows.find((row) => row.id === 'pdf')!
  assert.equal(adopted.category, 'Saúde')
  assert.equal(adopted.bank_transaction_id, 'provider:stable-purchase')
  assert.equal(adopted.space_id, null)
  assert.ok(rows.every((row) => row.owner_id === 'alice'))
  const repository = new D1FinanceRepository(db)
  const owner = await repository.load(
    {
      where: 'r.owner_id=? AND r.space_id IS NULL',
      ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
      value: 'alice',
      spaceId: null,
      subject: 'user:alice',
    },
    date.slice(0, 7),
    date,
  )
  const member = await repository.load(
    {
      where: 'r.owner_id=? AND r.space_id IS NULL',
      ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
      value: 'bob',
      spaceId: null,
      subject: 'user:bob',
    },
    date.slice(0, 7),
    date,
  )
  const shared = await repository.load(
    {
      where: 'r.space_id=?',
      ownWhere: 'r.space_id=?',
      value: 'home',
      spaceId: 'home',
      subject: 'space:home',
    },
    date.slice(0, 7),
    date,
  )
  assert.equal(owner.bankBalance?.amount, 50_050)
  assert.equal(owner.entries.length, 2)
  assert.equal(member.bankBalance, null)
  assert.equal(member.entries.length, 0)
  assert.equal(shared.bankBalance, null)
  assert.equal(shared.entries.length, 0)

  failTransactions = true
  await assert.rejects(() => syncConnection(env, connection, client))
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS count FROM entries WHERE bank_active=1').get()?.count,
    2,
  )
  assert.equal(sqlite.prepare('SELECT balance FROM bank_accounts').get()?.balance, 50_050)
  assert.equal(sqlite.prepare('SELECT lock_token FROM bank_connections').get()?.lock_token, null)
  failTransactions = false
  accountAvailable = false
  await syncConnection(env, connection, client)
  assert.equal(sqlite.prepare('SELECT active FROM bank_accounts').get()?.active, 0)
  const withoutAccount = await repository.load(
    {
      where: 'r.owner_id=? AND r.space_id IS NULL',
      ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
      value: 'alice',
      spaceId: null,
      subject: 'user:alice',
    },
    date.slice(0, 7),
    date,
  )
  assert.equal(withoutAccount.bankBalance?.amount, 0)
  assert.equal(withoutAccount.entries.length, 2)
})

test('sincronização: 500 transações cabem no orçamento de consultas D1 e uma falha não grava parcialmente', async (t) => {
  const { sqlite, db, queryCount } = database()
  t.after(() => sqlite.close())
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('bulk','alice','bulk-item','Teste','UPDATED')",
  )
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const connection = await ownedConnection(db, 'bulk', 'alice')
  const date = todayInManaus()
  let count = 500
  const client = {
    getItem: async () => ({
      id: 'bulk-item',
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Teste', isOpenFinance: true, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: 'bulk-account',
        itemId: 'bulk-item',
        name: 'Conta',
        type: 'BANK',
        currencyCode: 'BRL',
        balance: 12.34,
      },
    ],
    getTransactions: async () =>
      Array.from({ length: count }, (_, index) => ({
        id: `transaction-${index}`,
        accountId: 'bulk-account',
        description: `Compra ${index}`,
        amount: -1.01,
        date,
        currencyCode: 'BRL',
        type: 'DEBIT',
        status: 'POSTED',
        providerId: `stable-${index}`,
      })),
  }
  let before = queryCount()
  assert.equal((await syncConnection(env, connection, client)).imported, 500)
  assert.ok(
    queryCount() - before < 40,
    'Reserva consultas para sessão, autorização e limites do Worker Free',
  )
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM entries').get()?.count, 500)
  before = queryCount()
  assert.equal((await syncConnection(env, connection, client)).updated, 500)
  assert.ok(queryCount() - before < 40)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM entries').get()?.count, 500)
  count = 501
  await assert.rejects(() => syncConnection(env, connection, client))
  assert.equal(
    sqlite.prepare('SELECT COUNT(*) AS count FROM entries WHERE bank_active=1').get()?.count,
    500,
  )
})

test('sincronização: cartão vira card com fatura e limite, compras entram e pagamento de fatura não', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('card-conn','alice','card-item','Teste','UPDATED')",
  )
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const connection = await ownedConnection(db, 'card-conn', 'alice')
  const date = todayInManaus()
  const balance = 1000
  let withBills = true
  const row = (
    id: string,
    type: string,
    amount: number,
    description: string,
    bill = '2026-12',
    status = 'POSTED',
  ) => ({
    id,
    accountId: 'card-account',
    description,
    amount,
    date,
    currencyCode: 'BRL',
    type,
    status,
    providerId: `stable-${id}`,
    creditCardMetadata: withBills
      ? {
          billForecastDate: bill,
          ...(id === 'purchase' ? { installmentNumber: 1, totalInstallments: 3 } : {}),
        }
      : null,
  })
  const client = {
    getItem: async () => ({
      id: 'card-item',
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Teste', isOpenFinance: true, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: 'card-account',
        itemId: 'card-item',
        name: 'platinum',
        type: 'CREDIT',
        currencyCode: 'BRL',
        balance,
        number: '5706',
        creditData: { creditLimit: 7300, balanceDueDate: '2026-11-16' },
      },
    ],
    getTransactions: async () => [
      row('purchase', 'DEBIT', 120.5, 'Mercado'),
      row('refund', 'CREDIT', -20, 'Crédito de estorno'),
      row('payment', 'CREDIT', -500, 'Pagamento recebido'),
      row('closed', 'DEBIT', 50, 'Farmácia', '2026-11'),
      row('pending', 'DEBIT', 30, 'Padaria', '2026-12', 'PENDING'),
      row('old-bill', 'DEBIT', 80, 'Parcelamento de Fatura', '2026-11'),
      {
        ...row('later', 'DEBIT', 40, 'Curso 2/3'),
        creditCardMetadata: withBills
          ? { billForecastDate: '2026-12', installmentNumber: 2, totalInstallments: 3 }
          : null,
      },
    ],
  }

  // Act
  await syncConnection(env, connection, client)
  const schedule = sqlite.prepare('SELECT bill_schedule FROM cards').get()?.bill_schedule
  const later = {
    ...sqlite.prepare("SELECT date,installment FROM entries WHERE description='Curso 2/3'").get(),
  }
  const first = {
    ...sqlite.prepare("SELECT date,installment FROM entries WHERE description='Mercado'").get(),
  }
  withBills = false
  await syncConnection(env, connection, client)

  // Assert
  assert.deepEqual(later, { date: '2026-12-16', installment: '2/3' })
  assert.deepEqual(first, { date, installment: '1/3' })
  const bills = JSON.parse(String(schedule)) as {
    month: string
    amount: number
    items: { description: string; amount: number; installment?: string }[]
  }[]
  assert.deepEqual(
    bills.map(({ month, amount }) => ({ month, amount })),
    [
      { month: '2026-12', amount: 17_050 },
      { month: '2027-01', amount: 16_050 },
      { month: '2027-02', amount: 12_050 },
    ],
  )
  assert.deepEqual(bills[2].items, [{ description: 'Mercado', amount: 12_050, installment: '3/3' }])
  assert.ok(bills[0].items.some((item) => item.amount === -2_000))
  assert.equal(sqlite.prepare('SELECT bill_schedule FROM cards').get()?.bill_schedule, null)
  const cards = sqlite.prepare('SELECT * FROM cards').all() as Record<string, unknown>[]
  assert.equal(cards.length, 1)
  assert.equal(cards[0].name, 'platinum')
  assert.equal(cards[0].last_four, '5706')
  assert.equal(cards[0].credit_limit, 730_000)
  assert.equal(cards[0].debt, 100_000)
  assert.equal(cards[0].initial_debt, 100_000)
  assert.equal(cards[0].due_day, 16)
  const entries = sqlite
    .prepare('SELECT kind,amount,card_id,category FROM entries ORDER BY amount')
    .all() as Record<string, unknown>[]
  assert.equal(entries.find((entry) => entry.amount === 8_000)?.category, 'Dívidas')
  assert.ok(
    entries
      .filter((entry) => entry.amount !== 8_000)
      .every((entry) => entry.category === 'Sem categoria'),
  )
  assert.deepEqual(
    entries
      .filter((entry) => entry.amount !== 8_000)
      .map((entry) => [entry.kind, entry.amount, entry.card_id]),
    [
      ['income', 2_000, cards[0].id],
      ['expense', 3_000, cards[0].id],
      ['expense', 4_000, cards[0].id],
      ['expense', 5_000, cards[0].id],
      ['expense', 12_050, cards[0].id],
    ],
  )
  const loaded = await new D1FinanceRepository(db).load(
    {
      where: 'r.owner_id=? AND r.space_id IS NULL',
      ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
      value: 'alice',
      spaceId: null,
      subject: 'user:alice',
    },
    date.slice(0, 7),
    date,
  )
  assert.equal(loaded.bankBalance, null)
  assert.equal(loaded.totals.manualNet, 0)
})

test('sincronização: compra pendente entra marcada, vira lançada sem duplicar e herda categoria do estabelecimento', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('p-conn','alice','p-item','Teste','UPDATED'); INSERT INTO merchant_categories(owner_id,merchant,category) VALUES ('alice','espacoamanda','Estética')",
  )
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const connection = await ownedConnection(db, 'p-conn', 'alice')
  const date = todayInManaus()
  const row = (id: string, amount: number, description: string, status: string) => ({
    id,
    providerId: id,
    accountId: 'p-card',
    description,
    amount,
    date,
    currencyCode: 'BRL',
    type: 'DEBIT',
    status,
    category: 'Services',
  })
  let transactions = [
    row('uber', 20, 'Dl*Uberrides', 'POSTED'),
    row('salon-pending', 65, 'Espaco Amanda', 'PENDING'),
  ]
  const client = {
    getItem: async () => ({
      id: 'p-item',
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Teste', isOpenFinance: true, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: 'p-card',
        itemId: 'p-item',
        name: 'Cartão',
        type: 'CREDIT',
        currencyCode: 'BRL',
        balance: 85,
      },
    ],
    getTransactions: async () => transactions,
  }
  const list = () =>
    sqlite
      .prepare('SELECT description,amount,bank_pending,category FROM entries ORDER BY amount')
      .all()
      .map((entry) => ({ ...entry }))

  // Act
  await syncConnection(env, connection, client)
  const whilePending = list()
  transactions = [
    row('uber', 20, 'Dl*Uberrides', 'POSTED'),
    row('salon-posted', 65, 'Espaco Amanda', 'POSTED'),
    row('salon-pending', 65, 'Espaco Amanda', 'PENDING'),
  ]
  await syncConnection(env, connection, client)
  const afterPosting = list()
  transactions = [
    row('uber', 20, 'Dl*Uberrides', 'POSTED'),
    row('salon-posted', 65, 'Espaco Amanda', 'POSTED'),
    row('cancelled', 50.9, 'Mc Donalds', 'PENDING'),
  ]
  await syncConnection(env, connection, client)
  const withCancelled = list().length
  transactions = transactions.slice(0, 2)
  await syncConnection(env, connection, client)

  // Assert
  assert.deepEqual(whilePending, [
    { description: 'Dl*Uberrides', amount: 2_000, bank_pending: 0, category: 'Outros' },
    { description: 'Espaco Amanda', amount: 6_500, bank_pending: 1, category: 'Estética' },
  ])
  assert.deepEqual(afterPosting, [
    { description: 'Dl*Uberrides', amount: 2_000, bank_pending: 0, category: 'Outros' },
    { description: 'Espaco Amanda', amount: 6_500, bank_pending: 0, category: 'Estética' },
  ])
  assert.equal(withCancelled, 3)
  assert.deepEqual(list(), afterPosting)
})

test('sincronização: débito do banco com o valor da conta a pagar marca a conta como paga', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const date = todayInManaus()
  sqlite
    .prepare(
      "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('b-conn','alice','b-item','Teste','UPDATED'); ",
    )
    .run()
  const bill = sqlite.prepare(
    "INSERT INTO bills(id,owner_id,description,category,amount,due_date) VALUES (?,'alice',?,'Educação',?,?)",
  )
  bill.run('english', 'Inglês', 29_211, date)
  bill.run('rent', 'Aluguel', 29_211, date)
  bill.run('far', 'Faculdade', 52_000, date)
  sqlite
    .prepare(
      "INSERT INTO bills(id,owner_id,space_id,description,category,amount,due_date) VALUES ('shared','bob','home','Internet','Moradia',9_990,?)",
    )
    .run(date)
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const connection = await ownedConnection(db, 'b-conn', 'alice')
  const client = {
    getItem: async () => ({
      id: 'b-item',
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Teste', isOpenFinance: true, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: 'b-acc',
        itemId: 'b-item',
        name: 'Conta',
        type: 'BANK',
        currencyCode: 'BRL',
        balance: 10,
      },
    ],
    getTransactions: async () => [
      {
        id: 'boleto',
        providerId: 'boleto',
        accountId: 'b-acc',
        description: 'Pagamento de boleto',
        amount: -292.11,
        date,
        currencyCode: 'BRL',
        type: 'DEBIT',
        status: 'POSTED',
      },
      {
        id: 'internet',
        providerId: 'internet',
        accountId: 'b-acc',
        description: 'Pagamento de conta',
        amount: -99.9,
        date,
        currencyCode: 'BRL',
        type: 'DEBIT',
        status: 'POSTED',
      },
    ],
  }

  // Act
  await syncConnection(env, connection, client)
  await syncConnection(env, connection, client)

  // Assert
  const paid = sqlite
    .prepare('SELECT id FROM bills WHERE paid_entry_id IS NOT NULL ORDER BY id')
    .all()
    .map((row) => row.id)
  assert.equal(paid.length, 2)
  assert.ok(paid.includes('shared'))
  assert.ok(paid.some((id) => ['english', 'rent'].includes(String(id))))
  assert.equal(
    sqlite.prepare("SELECT category FROM entries WHERE description='Pagamento de boleto'").get()
      ?.category,
    'Educação',
  )
})

test('consentimento: validade e escopo gravados, vencido não consulta, apagar dados e auditoria imutável', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const { purgeConnectionData } = await import('../worker/banking/service.ts')
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('c-conn','alice','c-item','Banco Teste','UPDATED')",
  )
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const date = todayInManaus()
  let expiresAt = new Date(Date.now() + 365 * 86_400_000).toISOString()
  let accountsRead = 0
  const client = {
    getItem: async () => ({
      id: 'c-item',
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      createdAt: '2026-11-09T03:16:13.416Z',
      consentExpiresAt: expiresAt,
      products: ['ACCOUNTS', 'TRANSACTIONS'],
      connector: { id: 1, name: 'Banco Teste', isOpenFinance: true, isSandbox: true },
    }),
    getAccounts: async () => {
      accountsRead++
      return [
        {
          id: 'c-acc',
          itemId: 'c-item',
          name: 'Conta',
          type: 'BANK',
          currencyCode: 'BRL',
          balance: 10,
        },
      ]
    },
    getTransactions: async () => [
      {
        id: 'tx',
        providerId: 'tx',
        accountId: 'c-acc',
        description: 'Mercado',
        amount: -10,
        date,
        currencyCode: 'BRL',
        type: 'DEBIT',
        status: 'POSTED',
      },
    ],
  }

  // Act
  await syncConnection(env, await ownedConnection(db, 'c-conn', 'alice'), client)
  const consent = {
    ...sqlite
      .prepare('SELECT consent_granted_at,consent_expires_at,products FROM bank_connections')
      .get(),
  }
  expiresAt = new Date(Date.now() - 86_400_000).toISOString()
  const expired = await syncConnection(env, await ownedConnection(db, 'c-conn', 'alice'), client)
  const purgedAgain = await purgeConnectionData(db, 'c-conn', 'alice')
  const actions = sqlite
    .prepare('SELECT action,result FROM audit_events ORDER BY created_at,rowid')
    .all()
    .map((row) => `${row.action}:${row.result}`)

  // Assert
  assert.deepEqual(consent, {
    consent_granted_at: '2026-11-09T03:16:13.416Z',
    consent_expires_at: consent.consent_expires_at,
    products: '["ACCOUNTS","TRANSACTIONS"]',
  })
  assert.equal(expired.status, 'EXPIRED')
  assert.equal(accountsRead, 1)
  assert.deepEqual(purgedAgain, { entries: 0, accounts: 0 })
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM entries').get()?.n, 0)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM bank_accounts').get()?.n, 0)
  assert.deepEqual(actions, ['sync:ok', 'expire:ok', 'purge:ok'])
  assert.throws(() => sqlite.exec("UPDATE audit_events SET result='error'"), /append-only/)
  assert.throws(() => sqlite.exec('DELETE FROM audit_events'), /append-only/)
})

test('exclusão de conta: apaga os dados da pessoa, passa a banca para o outro integrante e mantém a auditoria', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const { deleteAccount } = await import('../worker/routes/account.ts')
  sqlite.exec(`
    INSERT INTO entries(id,owner_id,kind,description,category,amount,date) VALUES ('a-entry','alice','expense','Mercado','Mercado',1000,'2026-11-01');
    INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) VALUES ('a-shared','alice','home','expense','Feira','Mercado',2000,'2026-11-01');
    INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) VALUES ('b-shared','bob','home','expense','Luz','Moradia',3000,'2026-11-01');
    INSERT INTO cards(id,owner_id,name,due_day) VALUES ('a-card','alice','Cartão',10);
    INSERT INTO bills(id,owner_id,description,category,amount,due_date) VALUES ('a-bill','alice','Inglês','Educação',29211,'2026-11-05');
    INSERT INTO wishes(id,owner_id,name,price,target_date) VALUES ('a-wish','alice','PS5',380000,'2026-11-27');
    INSERT INTO settings(subject,budget) VALUES ('user:alice',117000);
    INSERT INTO passkeys(id,user_id,public_key,name) VALUES ('a-key','alice','x','Windows');
  `)

  // Act
  await deleteAccount(db, { DB: db } as Env, 'alice')

  // Assert
  const count = (sql: string) => sqlite.prepare(sql).get()?.n
  assert.equal(count("SELECT COUNT(*) AS n FROM users WHERE id='alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM entries WHERE owner_id='alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM entries WHERE owner_id='bob'"), 1)
  assert.equal(count("SELECT COUNT(*) AS n FROM cards WHERE owner_id='alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM bills WHERE owner_id='alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM wishes WHERE owner_id='alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM settings WHERE subject='user:alice'"), 0)
  assert.equal(count("SELECT COUNT(*) AS n FROM passkeys WHERE user_id='alice'"), 0)
  assert.equal(sqlite.prepare("SELECT owner_id FROM spaces WHERE id='home'").get()?.owner_id, 'bob')
  assert.equal(
    sqlite.prepare("SELECT role FROM members WHERE space_id='home' AND user_id='bob'").get()?.role,
    'owner',
  )
  assert.equal(
    count("SELECT COUNT(*) AS n FROM audit_events WHERE owner_id='alice' AND action='purge'"),
    1,
  )
})

test('MeuPluggy: lista de e-mails restringe; sem lista libera; demonstração nunca oferece', async () => {
  // Arrange
  const { meuPluggyAllowed } = await import('../worker/banking/service.ts')
  const pilot = { QUITANDA_MEUPLUGGY_USERS: ' Dona@Exemplo.com , outra@exemplo.com' } as Env

  // Act
  const owner = meuPluggyAllowed(pilot, 'dona@exemplo.com', true)
  const unconfirmed = meuPluggyAllowed(pilot, 'dona@exemplo.com', false)
  const friend = meuPluggyAllowed(pilot, 'amiga@exemplo.com', true)
  const local = meuPluggyAllowed({} as Env, 'amiga@exemplo.com')
  const demoMode = meuPluggyAllowed({ QUITANDA_DEMO: 'true' } as Env, 'dona@exemplo.com', true)

  // Assert
  assert.deepEqual([owner, unconfirmed, friend, local, demoMode], [true, false, false, true, false])
})

test('Sandbox: compra no cartão marcada CREDIT entra como gasto; estorno e produção seguem o tipo', () => {
  // Arrange
  const row = (description: string, type = 'CREDIT', amount = -55.9) =>
    ({
      id: description,
      description,
      date: '2026-12-01T03:00:00.000Z',
      type,
      status: 'POSTED',
      amount,
      currencyCode: 'BRL',
    }) as never
  const kind = (value: unknown, card: boolean, sandbox: boolean) =>
    normalizeTransaction(value as never, '2026-11-01', '2026-12-31', card, sandbox)?.kind

  // Act
  const kinds = [
    kind(row('NETFLIX.COM'), true, true),
    kind(row('Estorno de Uber Trip'), true, true),
    kind(row('NETFLIX.COM'), true, false),
    kind(row('Recebimento', 'CREDIT', 1500), false, true),
    kind(row('Mercado', 'DEBIT', 120.5), true, false),
  ]

  // Assert
  assert.deepEqual(kinds, ['expense', 'income', 'income', 'income', 'expense'])
})

test('estabelecimento: chave ignora prefixo do banco, parcela, acento e pontuação', async () => {
  // Arrange
  const { merchantKey } = await import('../shared/merchant.ts')

  // Act
  const keys = [
    'Espaco Amanda',
    'Espaço Amanda 2/3',
    'Compra no débito|ESPACO AMANDA',
    'Dl *Uberrides',
    'Dl*Uberrides',
  ].map(merchantKey)

  // Assert
  assert.deepEqual(keys, [
    'espacoamanda',
    'espacoamanda',
    'espacoamanda',
    'dluberrides',
    'dluberrides',
  ])
})

test('webhook: autentica header, ignora dados financeiros externos e deduplica eventos de itens conhecidos', async (t) => {
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('hook','alice','known-item','Teste','UPDATING')",
  )
  const secret = 'synthetic-webhook-secret-for-local-tests-only'
  const env = { DB: db, PLUGGY_WEBHOOK_SECRET: secret } as Env
  let jobs = 0
  const execution = {
    waitUntil: (_promise: Promise<unknown>) => {
      jobs++
    },
  } as ExecutionContext
  const payload = {
    event: 'item/updated',
    eventId: 'unique-test-event',
    itemId: 'known-item',
    clientUserId: 'bob',
    balance: 999999999,
    url: 'https://attacker.invalid',
  }
  const request = (authorization?: string, body = payload) =>
    new Request('https://quitanda.test/api/banking/webhook', {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(authorization ? { authorization } : {}) },
      body: JSON.stringify(body),
    })
  for (const authorization of [undefined, 'Bearer wrong-secret'])
    await assert.rejects(() => bankingWebhook(request(authorization), env, execution), {
      status: 401,
    })
  await assert.rejects(
    () =>
      bankingWebhook(
        request(`Bearer ${secret}`),
        { ...env, PLUGGY_WEBHOOK_SECRET: 'short' },
        execution,
      ),
    { status: 503 },
  )
  assert.equal((await bankingWebhook(request(`Bearer ${secret}`), env, execution)).status, 202)
  assert.equal((await bankingWebhook(request(`Bearer ${secret}`), env, execution)).status, 202)
  assert.equal(jobs, 1)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM bank_webhook_events').get()?.count, 1)
  await bankingWebhook(
    request(`Bearer ${secret}`, { ...payload, itemId: 'foreign-item', eventId: 'unknown-event' }),
    env,
    execution,
  )
  assert.equal(jobs, 1)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS count FROM entries').get()?.count, 0)
  assert.equal(sqlite.prepare('SELECT owner_id FROM bank_connections').get()?.owner_id, 'alice')
})

test('estado: carrega só o mês e o saldo por SQL bate com o cálculo sobre todo o histórico', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const { calculateSummary } = await import('../shared/finance.ts')
  const rows: [string, string, 'income' | 'expense', number, string, string | null][] = [
    ['old-income', 'alice', 'income', 500_000, '2026-08-05', null],
    ['old-expense', 'alice', 'expense', 12_345, '2026-09-30', null],
    ['month-start', 'alice', 'expense', 1_000, '2026-10-01', null],
    ['month-end', 'alice', 'income', 2_000, '2026-10-31', null],
    ['future', 'alice', 'expense', 9_999, '2026-11-02', null],
    ['shared', 'alice', 'expense', 7_777, '2026-10-10', 'home'],
    ['other-user', 'bob', 'income', 88_888, '2026-10-10', null],
  ]
  for (const [id, owner, kind, amount, date, space] of rows)
    sqlite
      .prepare(
        "INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) VALUES (?,?,?,?,'Teste','Outros',?,?)",
      )
      .run(id, owner, space, kind, amount, date)
  sqlite.exec(
    "INSERT INTO settings(subject,budget,debt_budget,opening_balance,monthly_income,strategy) VALUES ('user:alice',0,0,10000,0,'avalanche')",
  )
  const repository = new D1FinanceRepository(db)
  const personal = {
    where: 'r.owner_id=? AND r.space_id IS NULL',
    ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
    value: 'alice',
    spaceId: null,
    subject: 'user:alice',
  }
  const today = '2026-10-31'

  // Act
  const loaded = await repository.load(personal, '2026-10', today)
  const empty = await repository.load(personal, '2026-12', today)
  const history = sqlite
    .prepare("SELECT * FROM entries WHERE owner_id='alice' AND space_id IS NULL")
    .all() as unknown as Parameters<typeof calculateSummary>[0]

  // Assert
  assert.deepEqual(loaded.entries.map((entry) => entry.id).sort(), ['month-end', 'month-start'])
  assert.equal(loaded.hasEntries, true)
  assert.deepEqual(empty.entries, [])
  assert.equal(empty.hasEntries, true)
  const fromSql = calculateSummary(
    loaded.entries,
    [],
    loaded.settings,
    '2026-10',
    today,
    undefined,
    loaded.totals,
  )
  const fromHistory = calculateSummary(history, [], loaded.settings, '2026-10', today)
  assert.equal(fromSql.balance, 10_000 + 500_000 - 12_345 - 1_000 + 2_000)
  assert.deepEqual(fromSql, fromHistory)
})

test('Nossa banca: mostra a banca pessoal de quem escolheu, menos desejos com o olho fechado', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const { scopeInfo } = await import('../worker/scope.ts')
  sqlite.exec("UPDATE members SET share_personal=1 WHERE user_id='alice'")
  const rows: [string, string, string | null][] = [
    ['alice-personal', 'alice', null],
    ['bob-private', 'bob', null],
    ['shared', 'bob', 'home'],
  ]
  for (const [id, owner, space] of rows)
    sqlite
      .prepare(
        "INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) VALUES (?,?,?,'expense','Teste','Outros',100,'2026-10-10')",
      )
      .run(id, owner, space)
  sqlite.exec(
    "INSERT INTO wishes(id,owner_id,space_id,name,price,installments,monthly_rate,target_date,hidden) VALUES ('ps5','alice',NULL,'PS5',350000,1,0,'2026-11-25',1),('bike','alice',NULL,'Bike',90000,1,0,'2026-12-01',0)",
  )
  const session = {
    user: { id: 'bob', name: 'Bob', email: 'bob@test.invalid' },
    space: { id: 'home', name: 'Banca', owner_id: 'alice' },
    members: [],
  }

  // Act
  const shared = await new D1FinanceRepository(db).load(
    scopeInfo(session, 'nossa'),
    '2026-10',
    '2026-10-31',
  )

  // Assert
  assert.deepEqual(shared.entries.map((entry) => entry.id).sort(), ['alice-personal', 'shared'])
  assert.deepEqual(
    shared.wishes.map((wish) => wish.id),
    ['bike'],
  )
})

test('reconexão: novo consentimento continua as mesmas contas, sem duplicar saldo, cartão ou lançamentos', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const date = todayInManaus()
  const add = (id: string, item: string, extra = '') =>
    sqlite.exec(
      `INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status${extra ? ',disconnected_at' : ''}) VALUES ('${id}','alice','${item}','Banco','UPDATED'${extra})`,
    )
  const client = (suffix: string, balance: number) => ({
    getItem: async (id: string) => ({
      id,
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Banco', isOpenFinance: false, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: `bank-${suffix}`,
        itemId: suffix,
        name: 'Conta',
        type: 'BANK',
        number: '0001',
        balance,
        currencyCode: 'BRL',
      },
      {
        id: `card-${suffix}`,
        itemId: suffix,
        name: 'Cartão',
        type: 'CREDIT',
        number: '0002',
        balance: 200,
        currencyCode: 'BRL',
        creditData: { creditLimit: 1000 },
      },
    ],
    getTransactions: async (account: string) =>
      account.startsWith('bank')
        ? [
            {
              id: `tx-${suffix}`,
              description: 'Mercado',
              amount: 50,
              date,
              type: 'DEBIT',
              status: 'POSTED',
              currencyCode: 'BRL',
              category: null,
            },
          ]
        : [],
  })
  const env = { DB: db, PLUGGY_SANDBOX: 'true' } as Env
  const connection = (id: string) =>
    sqlite.prepare('SELECT * FROM bank_connections WHERE id=?').get(id)
  add('first', 'item-1')
  await syncConnection(env, connection('first') as never, client('1', 1000) as never)
  sqlite.exec(
    "UPDATE entries SET category='Mercado'; UPDATE bank_connections SET disconnected_at='2026-01-01',status='DISCONNECTED' WHERE id='first'",
  )
  add('second', 'item-2')

  // Act
  await syncConnection(env, connection('second') as never, client('2', 1500) as never)
  const count = (table: string) =>
    (sqlite.prepare(`SELECT COUNT(*) n FROM ${table}`).get() as { n: number }).n
  const bank = sqlite
    .prepare("SELECT connection_id,balance FROM bank_accounts WHERE type='BANK'")
    .get()
  const saved = sqlite.prepare('SELECT category,bank_active FROM entries').get()

  // Assert
  assert.equal(count('bank_accounts'), 2)
  assert.equal(count('cards'), 1)
  assert.equal(count('entries'), 1)
  assert.deepEqual({ ...bank }, { connection_id: 'second', balance: 150_000 })
  assert.deepEqual({ ...saved }, { category: 'Mercado', bank_active: 1 })
})

test('estorno: crédito no cartão herda a categoria da compra do mesmo estabelecimento', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  const date = todayInManaus()
  sqlite.exec(
    "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES ('refunds','alice','item-r','Banco','UPDATED')",
  )
  const transaction = (id: string, description: string, type: string, category: string | null) => ({
    id,
    description,
    amount: 30,
    date,
    type,
    status: 'POSTED',
    currencyCode: 'BRL',
    category,
  })
  const client = {
    getItem: async (id: string) => ({
      id,
      clientUserId: 'alice',
      status: 'UPDATED',
      executionStatus: 'SUCCESS',
      connector: { id: 1, name: 'Banco', isOpenFinance: false, isSandbox: true },
    }),
    getAccounts: async () => [
      {
        id: 'card-r',
        itemId: 'item-r',
        name: 'Cartão',
        type: 'CREDIT',
        number: '0009',
        balance: 0,
        currencyCode: 'BRL',
        creditData: { creditLimit: 1000 },
      },
    ],
    getTransactions: async () => [
      transaction('refund', 'Estorno de Uber Trip', 'CREDIT', null),
      transaction('buy', 'Uber Trip', 'DEBIT', 'Taxi and ride-hailing'),
    ],
  }
  const connection = sqlite.prepare("SELECT * FROM bank_connections WHERE id='refunds'").get()

  // Act
  await syncConnection(
    { DB: db, PLUGGY_SANDBOX: 'true' } as Env,
    connection as never,
    client as never,
  )
  const refund = sqlite.prepare("SELECT category,kind FROM entries WHERE kind='income'").get()

  // Assert
  assert.deepEqual({ ...refund }, { category: 'Transporte', kind: 'income' })
})

test('desempenho: lançamentos da Minha banca usam o índice do dono', (t) => {
  // Arrange
  const { sqlite } = database()
  t.after(() => sqlite.close())

  // Act
  const plan = sqlite
    .prepare(
      "EXPLAIN QUERY PLAN SELECT r.* FROM entries r WHERE r.owner_id='alice' AND r.space_id IS NULL AND r.bank_active=1 AND r.date>='2026-11-01' AND r.date<'2026-12-01'",
    )
    .all() as { detail: string }[]

  // Assert
  assert.match(plan[0].detail, /entries_owner_scope/)
})

function retentionFixture() {
  const { sqlite, db } = database()
  const env = {
    DB: db,
    PLUGGY_CLIENT_ID: crypto.randomUUID(),
    PLUGGY_CLIENT_SECRET: 'test-secret',
    PLUGGY_SANDBOX: 'true',
  } as Env
  const request = (path: string, method: string) => {
    const url = new URL(`https://quitanda.test${path}`)
    return bankingRoutes({
      db,
      env,
      path: url.pathname,
      method,
      url,
      request: new Request(url, { method }),
      user: { id: 'alice', email: 'alice@test.invalid', email_verified: true },
    } as never)
  }
  const add = (id: string, disconnected: string | null) => {
    sqlite
      .prepare(
        "INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status,disconnected_at,products) VALUES (?,'alice',?,'Banco','UPDATED',?,'[\"ACCOUNTS\"]')",
      )
      .run(id, `item-${id}`, disconnected)
    sqlite
      .prepare(
        "INSERT INTO bank_accounts(id,connection_id,owner_id,provider_account_id,name,type,currency,balance,number_masked,last_synced_at) VALUES (?,?,'alice',?,'Conta','BANK','BRL',1000,'•••• 0001','2026-11-10T21:04:00Z')",
      )
      .run(`a-${id}`, id, `p-${id}`)
    sqlite
      .prepare(
        "INSERT INTO entries(id,owner_id,kind,description,category,amount,date,bank_account_id,bank_transaction_id) VALUES (?,'alice','expense','Compra','Outros',100,'2026-11-10',?,?)",
      )
      .run(`e-${id}`, `a-${id}`, `t-${id}`)
  }
  const count = (table: string) =>
    (sqlite.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get() as { n: number }).n
  return { sqlite, request, add, count }
}

function stubProvider(t: { after: (fn: () => void) => void }) {
  const original = globalThis.fetch
  globalThis.fetch = (async (input: RequestInfo | URL) =>
    new URL(String(input)).pathname === '/auth'
      ? Response.json({ apiKey: 'test-key' })
      : Response.json({})) as typeof fetch
  t.after(() => {
    globalThis.fetch = original
  })
}

test('revogação: desconectar apaga os dados por padrão', async (t) => {
  // Arrange
  const { sqlite, request, add, count } = retentionFixture()
  t.after(() => sqlite.close())
  stubProvider(t)
  add('live', null)

  // Act
  const response = await request('/api/banking/connections/live', 'DELETE')

  // Assert
  assert.equal(response!.status, 200)
  assert.equal(count('bank_accounts'), 0)
  assert.equal(count('entries'), 0)
})

test('revogação: manter exige escolha e os dados aparecem como conexão encerrada', async (t) => {
  // Arrange
  const { sqlite, request, add, count } = retentionFixture()
  t.after(() => sqlite.close())
  stubProvider(t)
  add('live', null)

  // Act
  await request('/api/banking/connections/live?keep=1', 'DELETE')
  const listed = (await (await request('/api/banking/connections', 'GET'))!.json()) as {
    connections: unknown[]
    retained: { id: string; accounts: unknown[] }[]
  }
  const trail = sqlite.prepare("SELECT detail FROM audit_events WHERE action='revoke'").get() as {
    detail: string
  }

  // Assert
  assert.equal(count('entries'), 1)
  assert.deepEqual(listed.connections, [])
  assert.deepEqual(
    listed.retained.map((row) => [row.id, row.accounts.length]),
    [['live', 1]],
  )
  assert.match(trail.detail, /escolheu manter/)
})

test('revogação: dados mantidos podem ser apagados depois e conexão ativa não usa essa rota', async (t) => {
  // Arrange
  const { sqlite, request, add, count } = retentionFixture()
  t.after(() => sqlite.close())
  add('closed', '2026-11-10T21:42:00Z')
  add('active', null)

  // Act
  const refused = await request('/api/banking/connections/active/purge', 'POST').catch(
    (error: { status: number }) => error,
  )
  const erased = await request('/api/banking/connections/closed/purge', 'POST')
  const listed = (await (await request('/api/banking/connections', 'GET'))!.json()) as {
    retained: unknown[]
  }

  // Assert
  assert.equal((refused as { status: number }).status, 404)
  assert.equal(erased!.status, 200)
  assert.equal(count('bank_accounts'), 1)
  assert.deepEqual(listed.retained, [])
})
