import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readdirSync, readFileSync } from 'node:fs'
import { registerHooks } from 'node:module'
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
const { authenticate, digest, SESSION_IDLE, SESSION_MAX } = await import('../worker/auth.ts')

const token = 'a'.repeat(64)
const request = () =>
  new Request('http://localhost:5173/api/x', { headers: { cookie: `quitanda_session=${token}` } })

function database(expires: number, created: number) {
  const sqlite = new DatabaseSync(':memory:')
  const migrations = new URL('../migrations/', import.meta.url)
  for (const name of readdirSync(migrations)
    .filter((name) => name.endsWith('.sql'))
    .sort())
    sqlite.exec(readFileSync(new URL(name, migrations), 'utf8'))
  sqlite.exec(
    "INSERT INTO users(id,email,name,password_hash) VALUES ('alice','alice@test.invalid','Alice','x')",
  )
  sqlite
    .prepare('INSERT INTO sessions(token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)')
    .run(digest(token), 'alice', expires, created)
  const expiry = () =>
    (sqlite.prepare('SELECT expires_at FROM sessions').get() as { expires_at: number }).expires_at
  return { db: createD1(sqlite, () => {}), expiry }
}

test('an idle session expires after 12 hours', async () => {
  // Arrange
  const now = Date.now()
  const { db } = database(now - 1, now - SESSION_IDLE - 1)

  // Act
  const result = authenticate(request(), db)

  // Assert
  await assert.rejects(result, /expirou/)
})

test('using the app pushes the idle deadline forward', async () => {
  // Arrange
  const now = Date.now()
  const { db, expiry } = database(now + 2 * 3600000, now - 10 * 3600000)

  // Act
  await authenticate(request(), db)

  // Assert
  assert.ok(expiry() >= now + SESSION_IDLE - 1000)
})

test('an active session still ends 7 days after sign in', async () => {
  // Arrange
  const now = Date.now()
  const { db } = database(now + 3600000, now - SESSION_MAX - 1)

  // Act
  const result = authenticate(request(), db)

  // Assert
  await assert.rejects(result, /expirou/)
})

test('renewal never goes past the 7 day limit', async () => {
  // Arrange
  const now = Date.now()
  const created = now - SESSION_MAX + 3 * 3600000
  const { db, expiry } = database(now + 1000, created)

  // Act
  await authenticate(request(), db)

  // Assert
  assert.equal(expiry(), created + SESSION_MAX)
})
