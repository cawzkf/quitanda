import { test, expect, request } from '@playwright/test'
import { qaHeaders } from '../support/headers'

test('chat: consulta histórica e histórico respeitam usuário e banca autorizados', async () => {
  const alice = await request.newContext({
    baseURL: 'http://127.0.0.1:5173',
    extraHTTPHeaders: qaHeaders(),
  })
  const bob = await request.newContext({
    baseURL: 'http://127.0.0.1:5173',
    extraHTTPHeaders: qaHeaders(),
  })
  try {
    for (const [context, name] of [
      [alice, 'Chat Alice'],
      [bob, 'Chat Bruno'],
    ] as const) {
      const registered = await context.post('/api/auth/register', {
        data: {
          name,
          email: `chat-${crypto.randomUUID()}@example.test`,
          password: 'Uma-frase-de-teste-2026!',
        },
      })
      expect(registered.status(), await registered.text()).toBe(201)
    }
    expect(
      (await alice.post('/api/spaces', { data: { name: 'Chat compartilhado QA' } })).status(),
    ).toBe(201)
    const invite = await alice.post('/api/invites', { data: {} })
    expect(invite.status(), await invite.text()).toBe(201)
    const { token } = await invite.json()
    expect((await bob.post('/api/invites/accept', { data: { token } })).status()).toBe(200)
    for (const [scope, amount] of [
      ['minha', 12345],
      ['nossa', 9900],
    ] as const) {
      const response = await alice.post(`/api/entries?scope=${scope}`, {
        data: {
          kind: 'expense',
          description: 'Saúde QA',
          category: 'Saúde',
          amount,
          date: '2025-09-15',
        },
      })
      expect(response.status(), await response.text()).toBe(201)
    }
    const historical = await alice.post('/api/messages?scope=minha&month=2026-10', {
      data: { content: 'Quanto gastei em saúde em setembro de 2025?' },
    })
    expect(historical.status(), await historical.text()).toBe(201)
    const privateReply = (await historical.json())[1].content
    expect(privateReply).toContain('setembro de 2025')
    expect(privateReply).toContain('123,45')
    expect(privateReply).not.toContain('99,00')
    const shared = await bob.post('/api/messages?scope=nossa', {
      data: { content: 'Gastos de saúde em setembro de 2025' },
    })
    expect(shared.status(), await shared.text()).toBe(201)
    const sharedReply = (await shared.json())[1].content
    expect(sharedReply).toContain('Nossa banca')
    expect(sharedReply).toContain('99,00')
    expect(sharedReply).not.toContain('123,45')
    expect(await (await bob.get('/api/messages?scope=minha')).json()).toEqual([])
    expect(await (await alice.get('/api/messages?scope=nossa')).json()).toEqual([])
    expect((await (await alice.get('/api/messages?scope=minha')).json()).length).toBe(2)
    expect((await alice.delete('/api/messages?scope=minha')).status()).toBe(200)
    expect(await (await alice.get('/api/messages?scope=minha')).json()).toEqual([])
    expect((await (await bob.get('/api/messages?scope=nossa')).json()).length).toBe(2)
  } finally {
    await Promise.all([alice.dispose(), bob.dispose()])
  }
})
