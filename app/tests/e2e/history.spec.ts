import { test, expect, request } from '@playwright/test'
import { qaHeaders } from '../support/headers'

test('histórico: estado traz só o mês, saldo soma tudo e busca respeita a banca', async () => {
  // Arrange
  const [alice, bob] = await Promise.all(
    [0, 1].map(() =>
      request.newContext({ baseURL: 'http://127.0.0.1:5173', extraHTTPHeaders: qaHeaders() }),
    ),
  )
  try {
    for (const [context, name] of [
      [alice, 'Histórico Alice'],
      [bob, 'Histórico Bruno'],
    ] as const) {
      const registered = await context.post('/api/auth/register', {
        data: {
          name,
          email: `history-${crypto.randomUUID()}@example.test`,
          password: 'Uma-frase-de-teste-2026!',
        },
      })
      expect(registered.status(), await registered.text()).toBe(201)
    }
    const marker = `Feira${crypto.randomUUID().slice(0, 8)}`
    for (const [context, date, amount, kind] of [
      [alice, '2025-03-10', 50_000, 'income'],
      [alice, '2025-04-20', 1_234, 'expense'],
      [bob, '2025-04-20', 9_999, 'expense'],
    ] as const) {
      const response = await context.post('/api/entries?scope=minha', {
        data: { kind, description: `${marker} 50%_x`, category: 'Mercado', amount, date },
      })
      expect(response.status(), await response.text()).toBe(201)
    }

    // Act
    const april = await (await alice.get('/api/state?scope=minha&month=2025-04')).json()
    const may = await (await alice.get('/api/state?scope=minha&month=2025-05')).json()
    const search = await alice.get(
      `/api/entries/search?scope=minha&q=${encodeURIComponent(marker.toLowerCase() + ' 50%_')}`,
    )
    const wildcard = await alice.get(
      `/api/entries/search?scope=minha&q=${encodeURIComponent(marker + '%x')}`,
    )
    const identities = await alice.get(
      '/api/import/identities?scope=minha&from=2025-04-20&to=2025-03-01',
    )

    // Assert
    expect(april.entries.map((entry: { amount: number }) => entry.amount)).toEqual([1_234])
    expect(may.entries).toEqual([])
    expect(may.hasEntries).toBe(true)
    expect(may.summary.balance).toBe(50_000 - 1_234)
    expect(search.status()).toBe(200)
    const found = await search.json()
    expect(found.map((entry: { amount: number }) => entry.amount).sort()).toEqual([1_234, 50_000])
    expect(await wildcard.json()).toEqual([])
    expect(identities.status()).toBe(400)
  } finally {
    await alice.dispose()
    await bob.dispose()
  }
})
