import { test } from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { createD1 } from '../node/d1.ts'
import type { Env } from '../worker/http.ts'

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
const { emailPublic } = await import('../worker/routes/email.ts')
const { issueEmailToken } = await import('../worker/mail.ts')
const { verifyPassword } = await import('../worker/auth.ts')

function database() {
  const sqlite = new DatabaseSync(':memory:')
  const migrations = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'))
  sqlite.exec(
    "INSERT INTO users(id,email,name,password_hash) VALUES ('alice','alice@test.invalid','Alice','x'); INSERT INTO sessions(token_hash,user_id,expires_at) VALUES ('s1','alice',9999999999999)",
  )
  return { sqlite, db: createD1(sqlite, () => {}) }
}

const call = (db: D1Database, path: string, body: unknown) => {
  const url = new URL(path, 'http://localhost:5173')
  const request = new Request(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', origin: url.origin },
    body: JSON.stringify(body),
  })
  return emailPublic({ request, db, url, path: url.pathname, method: 'POST' }, {} as Env)
}

test('e-mail: confirmação vale uma vez; esqueci a senha não revela conta; redefinir troca a senha e encerra sessões', async (t) => {
  // Arrange
  const { sqlite, db } = database()
  t.after(() => sqlite.close())
  t.mock.method(console, 'log', () => undefined)
  const verify = await issueEmailToken(db, 'alice', 'verify')

  // Act
  await call(db, '/api/auth/verify-email', { token: verify })
  const verifiedAt = sqlite.prepare("SELECT email_verified_at FROM users WHERE id='alice'").get()
  const reusedVerify = await call(db, '/api/auth/verify-email', { token: verify }).catch(
    (error: { status?: number }) => error.status,
  )
  const unknown = await (await call(db, '/api/auth/forgot-password', {
    email: 'ninguem@test.invalid',
  }))!.json()
  const known = await (await call(db, '/api/auth/forgot-password', {
    email: 'alice@test.invalid',
  }))!.json()
  const reset = await issueEmailToken(db, 'alice', 'reset')
  await call(db, '/api/auth/reset-password', { token: reset, password: 'senha-nova-bem-longa' })
  const reusedReset = await call(db, '/api/auth/reset-password', {
    token: reset,
    password: 'outra-senha-bem-longa',
  }).catch((error: { status?: number }) => error.status)
  const stored = sqlite.prepare("SELECT password_hash FROM users WHERE id='alice'").get()

  // Assert
  assert.ok(verifiedAt?.email_verified_at)
  assert.equal(reusedVerify, 400)
  assert.deepEqual(unknown, known)
  assert.equal(reusedReset, 400)
  assert.equal(await verifyPassword('senha-nova-bem-longa', String(stored?.password_hash)), true)
  assert.equal(sqlite.prepare('SELECT COUNT(*) AS n FROM sessions').get()?.n, 0)
  await assert.rejects(call(db, '/api/auth/verify-email', { token: 'x'.repeat(64) }), {
    status: 400,
  })
})
