import { test, expect, request, type APIRequestContext } from '@playwright/test'
import { qaHeaders } from '../support/headers'

const origin = 'http://127.0.0.1:5173'
const missingConnection = '99999999-9999-4999-8999-999999999999'

async function register() {
  const context = await request.newContext({ baseURL: origin, extraHTTPHeaders: qaHeaders() })
  const registration = await context.post('/api/auth/register', {
    data: {
      name: 'Privacidade bancária QA',
      email: `bank-privacy-${crypto.randomUUID()}@example.test`,
      password: 'Uma-senha-de-teste-bancos-2026!',
    },
  })
  expect(registration.status(), await registration.text()).toBe(201)
  return context
}

async function checkMissingOwnership(context: APIRequestContext) {
  for (const response of [
    await context.post(`/api/banking/connections/${missingConnection}/sync`, { data: {} }),
    await context.delete(`/api/banking/connections/${missingConnection}`),
    await context.post('/api/banking/connect-token', {
      data: { connection_id: missingConnection },
    }),
  ]) {
    expect(response.status(), await response.text()).toBe(404)
    expect(response.headers()['cache-control']).toBe('no-store')
  }
}

test('bancos: sessão e origem são obrigatórias nas rotas de conexão', async () => {
  const anonymous = await request.newContext({ baseURL: origin, extraHTTPHeaders: qaHeaders() })
  try {
    for (const path of ['/api/banking/status', '/api/banking/connections']) {
      const response = await anonymous.get(path)
      expect(response.status()).toBe(401)
      expect(response.headers()['cache-control']).toBe('no-store')
    }
    expect((await anonymous.post('/api/banking/connect-token', { data: {} })).status()).toBe(401)
  } finally {
    await anonymous.dispose()
  }

  const owner = await register()
  try {
    for (const path of ['/api/banking/connect-token', '/api/banking/connections']) {
      const response = await owner.post(path, {
        headers: { Origin: 'https://attacker.example' },
        data: {},
      })
      expect(response.status()).toBe(403)
    }
    await checkMissingOwnership(owner)
  } finally {
    await owner.dispose()
  }
})

test('bancos: participante da Nossa banca não ganha acesso a conexões pessoais', async () => {
  const owner = await register()
  const member = await register()
  try {
    expect(
      (await owner.post('/api/spaces', { data: { name: 'Banca privacidade bancária' } })).status(),
    ).toBe(201)
    const invitation = await owner.post('/api/invites', { data: {} })
    const { token } = await invitation.json()
    expect((await member.post('/api/invites/accept', { data: { token } })).status()).toBe(200)

    for (const context of [owner, member]) {
      for (const scope of ['minha', 'nossa']) {
        const response = await context.get(`/api/banking/connections?scope=${scope}`)
        expect(response.status(), await response.text()).toBe(200)
        expect(await response.json()).toEqual({ connections: [], retained: [] })
      }
      await checkMissingOwnership(context)
    }
  } finally {
    await Promise.all([owner.dispose(), member.dispose()])
  }
})

test('bancos: ausência de credenciais informa indisponibilidade sem simular conexão', async () => {
  const owner = await register()
  try {
    const response = await owner.get('/api/banking/status')
    expect(response.status()).toBe(200)
    const status = await response.json()
    expect(status.provider).toBe('pluggy')
    expect(typeof status.configured).toBe('boolean')
    expect(JSON.stringify(status)).not.toMatch(/clientId|clientSecret|apiKey|accessToken/)
    test.skip(status.configured, 'Verificação voltada ao ambiente local sem credenciais')
    const connect = await owner.post('/api/banking/connect-token', { data: {} })
    expect(connect.status(), await connect.text()).toBe(503)
    expect(await connect.json()).not.toHaveProperty('accessToken')
    expect(await (await owner.get('/api/banking/connections')).json()).toEqual({
      connections: [],
      retained: [],
    })
  } finally {
    await owner.dispose()
  }
})
