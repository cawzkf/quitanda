import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { createD1 } from '../node/d1.ts'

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
const { passkeyPublic } = await import('../worker/routes/passkeys.ts')

function database() {
  const sqlite = new DatabaseSync(':memory:')
  const migrations = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'))
  return { sqlite, db: createD1(sqlite, () => {}) }
}

const call = (db: D1Database, address: string, path: string, body: unknown = {}) => {
  const url = new URL(path, address)
  const request = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: url.origin },
    body: JSON.stringify(body),
  })
  return passkeyPublic({ request, db, url, path: url.pathname, method: 'POST' })
}

test('passkey: endereço IP é recusado, desafio vale uma vez e passkey desconhecida não entra', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())

  // Act
  const ip = call(db, 'http://127.0.0.1:5173', '/api/passkeys/login/options')
  const started = (await (await call(
    db,
    'http://localhost:5173',
    '/api/passkeys/login/options',
  ))!.json()) as { challengeId: string; options: { rpId: string; challenge: string } }
  const unknown = call(db, 'http://localhost:5173', '/api/passkeys/login/verify', {
    challengeId: started.challengeId,
    response: { id: 'nao-cadastrada', rawId: 'nao-cadastrada', type: 'public-key', response: {} },
  })
  const reused = call(db, 'http://localhost:5173', '/api/passkeys/login/verify', {
    challengeId: started.challengeId,
    response: { id: 'nao-cadastrada' },
  })

  // Assert
  await assert.rejects(ip, { status: 400 })
  assert.equal(started.options.rpId, 'localhost')
  assert.ok(started.options.challenge.length > 20)
  await assert.rejects(unknown, { status: 401 })
  await assert.rejects(reused, { status: 400 })
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM webauthn_challenges').get()?.n, 0)
})
