import { test, expect, request } from '@playwright/test'
import { localToday } from '../../src/lib/money'
import { qaHeaders } from '../support/headers'

test('associação de cartão respeita a banca real do lançamento em criação e edição', async () => {
  const origin = 'http://127.0.0.1:5173'
  const context = await request.newContext({
    baseURL: origin,
    extraHTTPHeaders: qaHeaders(),
  })
  const registration = await context.post('/api/auth/register', {
    data: {
      name: 'Associação QA',
      email: `cards-${crypto.randomUUID()}@example.test`,
      password: 'Senha-de-teste-cartoes-2026!',
    },
  })
  expect(registration.status()).toBe(201)
  expect(
    (await context.post('/api/spaces', { data: { name: 'Banca associação QA' } })).status(),
  ).toBe(201)
  const cardData = {
    name: 'Cartão QA',
    debt: 10000,
    credit_limit: 20000,
    monthly_rate: 0,
    due_day: 20,
    color: '#2e7d4f',
  }
  expect((await context.post('/api/cards?scope=minha', { data: cardData })).status()).toBe(201)
  expect((await context.post('/api/cards?scope=nossa', { data: cardData })).status()).toBe(201)
  const personal = await (await context.get('/api/state?scope=minha')).json()
  const shared = await (await context.get('/api/state?scope=nossa')).json()
  const personalCard = personal.cards[0].id
  const sharedCard = shared.cards[0].id
  const entry = {
    kind: 'expense',
    description: 'Despesa com cartão',
    category: 'Mercado',
    amount: 1000,
    date: localToday(),
  }
  expect(
    (
      await context.post('/api/entries?scope=nossa', { data: { ...entry, card_id: personalCard } })
    ).status(),
  ).toBe(400)
  expect(
    (
      await context.post('/api/entries?scope=minha', { data: { ...entry, card_id: sharedCard } })
    ).status(),
  ).toBe(400)
  const response = await context.post('/api/entries?scope=nossa', {
    data: { ...entry, card_id: sharedCard },
  })
  expect(response.status()).toBe(201)
  const { id } = await response.json()
  // A caller cannot bypass record scoping by changing the scope query parameter.
  expect(
    (
      await context.patch(`/api/entries/${id}?scope=minha`, {
        data: { ...entry, card_id: personalCard },
      })
    ).status(),
  ).toBe(400)
  expect(
    (
      await context.patch(`/api/entries/${id}?scope=minha`, {
        data: { ...entry, card_id: sharedCard },
      })
    ).status(),
  ).toBe(200)
  const after = await (await context.get('/api/state?scope=nossa')).json()
  expect(after.entries[0].card_id).toBe(sharedCard)
  expect((await (await context.get('/api/state?scope=minha')).json()).entries).toHaveLength(0)
  await context.dispose()
})
