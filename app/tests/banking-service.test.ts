import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { importIdentity } from '../shared/importIdentity.ts'
import { PluggyClient } from '../worker/banking/pluggy.ts'
import type { Env } from '../worker/http.ts'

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
const { checkItem, ownedConnection, syncConnection } = await import('../worker/banking/service.ts')
const { D1FinanceRepository } = await import('../worker/repositories/D1FinanceRepository.ts')
const { todayInManaus } = await import('../shared/finance.ts')
const { bankingWebhook } = await import('../worker/routes/banking.ts')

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
  assert.throws(
    () =>
      checkItem({ ...real, connector: { ...real.connector, isOpenFinance: false } }, 'alice', live),
    { status: 400 },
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
  class Statement {
    sql: string
    values: (string | number | null)[] = []
    constructor(sql: string) {
      this.sql = sql
    }
    bind(...values: (string | number | null)[]) {
      assert.ok(values.length <= 100, 'D1 permite até 100 parâmetros por consulta')
      this.values = values
      return this
    }
    async first() {
      queries++
      return sqlite.prepare(this.sql).get(...this.values) ?? null
    }
    async all() {
      queries++
      return { results: sqlite.prepare(this.sql).all(...this.values), meta: {} }
    }
    async run() {
      queries++
      const result = sqlite.prepare(this.sql).run(...this.values)
      return { results: [], success: true, meta: { changes: Number(result.changes) } }
    }
  }
  const db = {
    prepare(sql: string) {
      return new Statement(sql)
    },
    async batch(statements: Statement[]) {
      sqlite.exec('BEGIN')
      try {
        const results = []
        for (const statement of statements)
          results.push(
            await (/^\s*SELECT\b/i.test(statement.sql) ? statement.all() : statement.run()),
          )
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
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
      value: 'bob',
      spaceId: null,
      subject: 'user:bob',
    },
    date.slice(0, 7),
    date,
  )
  const shared = await repository.load(
    { where: 'r.space_id=?', value: 'home', spaceId: 'home', subject: 'space:home' },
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
