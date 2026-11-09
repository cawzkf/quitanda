import { test } from 'node:test'
import assert from 'node:assert/strict'
import { PluggyClient } from '../worker/banking/pluggy.ts'

const credentials = { clientId: 'test-client', clientSecret: 'server-secret-do-not-expose' }
const itemId = '11111111-1111-4111-8111-111111111111'
const accountId = '22222222-2222-4222-8222-222222222222'
const firstTransaction = '33333333-3333-4333-8333-333333333333'
const secondTransaction = '44444444-4444-4444-8444-444444444444'
const item = {
  id: itemId,
  clientUserId: 'owner-from-session',
  status: 'UPDATED',
  executionStatus: 'SUCCESS',
  connector: { id: 1, name: 'Test Bank', isOpenFinance: true, isSandbox: false },
}
const transaction = (id: string) => ({
  id,
  accountId,
  description: 'Compra de teste',
  date: '2026-10-18T00:00:00.000Z',
  amount: -10,
  currencyCode: 'BRL',
  type: 'DEBIT',
  status: 'POSTED',
})

type Call = { url: URL; init: RequestInit }

function provider(reply: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = []
  const fetcher: typeof fetch = async (input, init = {}) => {
    const call = { url: new URL(input instanceof Request ? input.url : String(input)), init }
    calls.push(call)
    assert.equal(call.url.origin, 'https://api.pluggy.ai')
    if (call.url.pathname === '/auth') {
      assert.equal(init.method, 'POST')
      assert.deepEqual(JSON.parse(String(init.body)), credentials)
      return Response.json({ apiKey: 'server-api-key' })
    }
    assert.equal(new Headers(init.headers).get('X-API-KEY'), 'server-api-key')
    assert.equal(call.url.searchParams.has('clientSecret'), false)
    if (call.url.pathname === '/connectors/1') return Response.json(item.connector)
    return reply(call)
  }
  return { client: new PluggyClient(credentials, fetcher), calls }
}

test('Pluggy: emite somente token curto com vínculo no usuário do servidor', async () => {
  const { client, calls } = provider(({ url, init }) => {
    assert.equal(url.pathname, '/connect_token')
    const payload = JSON.parse(String(init.body))
    assert.equal(payload.options.clientUserId, 'owner-from-session')
    assert.equal(payload.clientUserId, undefined)
    assert.equal(payload.options.avoidDuplicates, true)
    assert.equal(payload.clientSecret, undefined)
    assert.equal(payload.itemId, undefined)
    return Response.json({ accessToken: 'short-connect-token' })
  })
  assert.deepEqual(await client.createConnectToken('owner-from-session'), {
    accessToken: 'short-connect-token',
  })
  assert.equal(calls.length, 2)
})

test('Pluggy: token de atualização é limitado ao item solicitado', async () => {
  const { client } = provider(({ init }) => {
    const payload = JSON.parse(String(init.body))
    assert.equal(payload.itemId, itemId)
    assert.equal(payload.options.clientUserId, 'owner-from-session')
    return Response.json({ accessToken: 'short-connect-token' })
  })
  await client.createConnectToken('owner-from-session', itemId)
})

test('Pluggy: credenciais ausentes impedem chamadas de rede', async () => {
  let networkCalls = 0
  const fetcher: typeof fetch = async () => {
    networkCalls++
    throw new Error('Network must not be called')
  }
  for (const invalid of [
    { clientId: '', clientSecret: '' },
    { clientId: 'client', clientSecret: '' },
    { clientId: '', clientSecret: 'secret' },
  ]) {
    await assert.rejects(async () => {
      const client = new PluggyClient(invalid, fetcher)
      await client.createConnectToken('owner')
    })
  }
  assert.equal(networkCalls, 0)
})

test('Pluggy: reutiliza API key entre leituras e mantém credenciais de clientes isoladas', async () => {
  const { client, calls } = provider(() => Response.json(item))
  await client.getItem(itemId)
  await client.getItem(itemId)
  assert.equal(calls.filter(({ url }) => url.pathname === '/auth').length, 1)

  const foreignCredentials = { clientId: 'another-client', clientSecret: 'another-secret' }
  let authenticated = false
  const foreignFetcher: typeof fetch = async (input, init) => {
    if (new URL(String(input)).pathname === '/auth') {
      assert.deepEqual(JSON.parse(String(init?.body)), foreignCredentials)
      authenticated = true
      return Response.json({ apiKey: 'other-client-key' })
    }
    assert.equal(new Headers(init?.headers).get('X-API-KEY'), 'other-client-key')
    return Response.json(
      new URL(String(input)).pathname === '/connectors/1' ? item.connector : item,
    )
  }
  await new PluggyClient(foreignCredentials, foreignFetcher).getItem(itemId)
  assert.equal(authenticated, true)
})

test('Pluggy: lê todas as páginas por cursor sem usar endpoint depreciado', async () => {
  const { client, calls } = provider(({ url }) => {
    assert.equal(url.pathname, '/v2/transactions')
    assert.equal(url.searchParams.get('accountId'), accountId)
    if (!url.searchParams.has('after')) {
      assert.equal(url.searchParams.get('dateFrom'), '2026-10-01')
      assert.equal(url.searchParams.get('dateTo'), '2026-10-19')
      return Response.json({
        results: [transaction(firstTransaction)],
        next: `?accountId=${accountId}&dateFrom=2026-10-01&dateTo=2026-10-19&after=opaque%2Bcursor%3D`,
      })
    }
    assert.equal(url.searchParams.get('after'), 'opaque+cursor=')
    return Response.json({ results: [transaction(secondTransaction)], next: null })
  })
  const rows = await client.getTransactions(accountId, '2026-10-01', '2026-10-19')
  assert.deepEqual(
    rows.map((row) => row.id),
    [firstTransaction, secondTransaction],
  )
  assert.equal(calls.filter(({ url }) => url.pathname === '/v2/transactions').length, 2)
})

test('Pluggy: paginação rejeita redirecionamento, troca de conta e cursor repetido', async () => {
  for (const next of [
    'https://attacker.example/steal-key',
    '//attacker.example/steal-key',
    `?accountId=${itemId}&after=cursor`,
    `?accountId=${accountId}&after=repeated`,
  ]) {
    const { client, calls } = provider(() => Response.json({ results: [], next }))
    await assert.rejects(() => client.getTransactions(accountId))
    assert.ok(calls.length <= 4, 'Repeated cursor must fail promptly')
  }
})

test('Pluggy: erro externo não expõe segredos ou dados pessoais', async () => {
  const sensitive = `${credentials.clientSecret} server-api-key CPF 12345678900`
  const { client } = provider(() => new Response(sensitive, { status: 500 }))
  await assert.rejects(
    () => client.getItem(itemId),
    (error: Error) => {
      assert.equal(error.message.includes(credentials.clientSecret), false)
      assert.equal(error.message.includes('server-api-key'), false)
      assert.equal(error.message.includes('12345678900'), false)
      return true
    },
  )
})

test('Pluggy: recusa redirecionamentos HTTP em chamadas com API key', async () => {
  let requests = 0
  const { client } = provider(({ init }) => {
    requests++
    assert.equal(init.redirect, 'manual')
    return new Response(null, { status: 302, headers: { Location: 'https://attacker.invalid' } })
  })
  await assert.rejects(() => client.getItem(itemId))
  assert.equal(requests, 1)
})

test('Pluggy: preserva o receptor global exigido pelo fetch nativo do Worker', async () => {
  const client = new PluggyClient(credentials, async function (this: typeof globalThis, input) {
    assert.equal(this, globalThis)
    const url = new URL(String(input))
    return Response.json(
      url.pathname === '/auth'
        ? { apiKey: 'synthetic-key' }
        : url.pathname === '/connectors/1'
          ? item.connector
          : item,
    )
  })
  assert.equal((await client.getItem(itemId)).id, itemId)
})

test('Pluggy: revogação usa DELETE no item e aceita resposta sem corpo', async () => {
  const { client } = provider(({ url, init }) => {
    assert.equal(url.pathname, `/items/${itemId}`)
    assert.equal(init.method, 'DELETE')
    return new Response(null, { status: 204 })
  })
  await client.deleteItem(itemId)
})

test('Pluggy: Sandbox lista bancos fictícios e produção permite somente Open Finance regulado', async () => {
  const rows = [
    { id: 1, name: 'Banco real regulado', isOpenFinance: true, isSandbox: false },
    { id: 2, name: 'Banco sintético regulado', isOpenFinance: true, isSandbox: true },
    { id: 3, name: 'Conector direto', isOpenFinance: false, isSandbox: false },
    { id: 4, name: 'Fluxo básico fictício', isOpenFinance: false, isSandbox: true },
    { id: 200, name: 'MeuPluggy', isOpenFinance: false, isSandbox: false },
  ]
  const { client } = provider(({ url }) => {
    assert.equal(url.pathname, '/connectors')
    assert.equal(
      url.searchParams.get('isOpenFinance'),
      url.searchParams.get('sandbox') === 'true' ? null : 'true',
    )
    return Response.json({ results: rows, page: 1, totalPages: 1, total: rows.length })
  })
  assert.deepEqual(
    (await client.listConnectors(false)).map((row) => row.id),
    [1],
  )
  assert.deepEqual(
    (await client.listConnectors(true)).map((row) => row.id),
    [2, 4, 200],
  )
})

test('Pluggy: valida ambiente pelo catálogo mesmo quando item traz conector resumido', async () => {
  const { client, calls } = provider(({ url }) => {
    if (url.pathname === `/items/${itemId}`)
      return Response.json({ ...item, connector: { id: 42, name: 'Banco fictício' } })
    assert.equal(url.pathname, '/connectors/42')
    return Response.json({ id: 42, name: 'Banco fictício', isSandbox: true, isOpenFinance: false })
  })
  assert.equal((await client.getItem(itemId)).connector.isSandbox, true)
  assert.equal((await client.getItem(itemId)).connector.isOpenFinance, false)
  assert.equal(calls.filter(({ url }) => url.pathname === '/connectors/42').length, 1)
})

test('Pluggy: pagina contas e rejeita conta vinculada a outro item', async () => {
  const bankAccount = {
    id: accountId,
    itemId,
    name: 'Conta de teste',
    type: 'BANK',
    balance: 12.34,
    currencyCode: 'BRL',
  }
  const otherAccountId = '55555555-5555-4555-8555-555555555555'
  const { client } = provider(({ url }) => {
    assert.equal(url.pathname, '/accounts')
    assert.equal(url.searchParams.get('itemId'), itemId)
    return Response.json({
      results: [
        { ...bankAccount, id: url.searchParams.get('page') === '1' ? accountId : otherAccountId },
      ],
      page: Number(url.searchParams.get('page')),
      totalPages: 2,
      total: 2,
    })
  })
  assert.deepEqual(
    (await client.getAccounts(itemId)).map((row) => row.id),
    [accountId, otherAccountId],
  )
  const foreign = provider(() =>
    Response.json({ results: [{ ...bankAccount, itemId: otherAccountId }], totalPages: 1 }),
  )
  await assert.rejects(() => foreign.client.getAccounts(itemId))
})

test('Pluggy: rejeita transação de outra conta mesmo em página válida', async () => {
  const { client } = provider(() =>
    Response.json({
      results: [{ ...transaction(firstTransaction), accountId: itemId }],
      next: null,
    }),
  )
  await assert.rejects(() => client.getTransactions(accountId))
})

test('Pluggy: período acima do limite falha sem baixar páginas desnecessárias ou retornar parcial', async () => {
  const { client, calls } = provider(() =>
    Response.json({
      results: Array.from({ length: 500 }, (_, index) => transaction(`transaction-${index}`)),
      next: `?accountId=${accountId}&after=more`,
    }),
  )
  await assert.rejects(() => client.getTransactions(accountId), /500/)
  assert.equal(calls.filter(({ url }) => url.pathname === '/v2/transactions').length, 1)
})
