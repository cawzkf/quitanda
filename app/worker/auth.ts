import { scrypt, randomBytes, timingSafeEqual, createHash } from 'node:crypto'
import type { User } from '../shared/types'
import { HttpError } from './errors'

export const token = () => randomBytes(32).toString('hex')
export const digest = (value: string) => createHash('sha256').update(value).digest('hex')
const derive = (password: string, salt: string, parallelism = 5) =>
  new Promise<Buffer>((resolve, reject) => {
    scrypt(
      password,
      salt,
      64,
      { N: 16384, r: 8, p: parallelism, maxmem: 32 * 1024 * 1024 },
      (error, key) => (error ? reject(error) : resolve(key)),
    )
  })
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return `scrypt:16384:8:5:${salt}:${(await derive(password, salt)).toString('hex')}`
}
export async function verifyPassword(password: string, stored: string) {
  const parts = stored.split(':')
  const legacy = parts.length === 3 && parts[0] === 'scrypt'
  if (!legacy && (parts.length !== 6 || parts.slice(0, 4).join(':') !== 'scrypt:16384:8:5'))
    return false
  const salt = legacy ? parts[1] : parts[4]
  const hash = legacy ? parts[2] : parts[5]
  if (!/^[a-f0-9]{32}$/.test(salt) || !/^[a-f0-9]{128}$/.test(hash)) return false
  const actual = await derive(password, salt, legacy ? 1 : 5)
  const expected = Buffer.from(hash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
export async function rateLimit(db: D1Database, key: string, limit: number, seconds = 900) {
  const now = Math.floor(Date.now() / 1000)
  const result = await db
    .prepare(
      `INSERT INTO rate_limits(key,hits,expires_at) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET hits=CASE WHEN expires_at<=? THEN 1 ELSE hits+1 END, expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING hits`,
    )
    .bind(key, now + seconds, now, now)
    .first<{ hits: number }>()
  if (result!.hits > limit)
    throw new HttpError(429, 'Muitas tentativas. Aguarde alguns minutos e tente novamente.')
}
/** Sessions end after 12h without use and never outlive 7 days, even when kept active. */
export const SESSION_IDLE = 12 * 3600000
export const SESSION_MAX = 7 * 86400000
const SESSION_TOUCH = 3600000
export function sessionCookie(request: Request, value: string, age = SESSION_MAX / 1000) {
  const secure = new URL(request.url).protocol === 'https:' ? '; Secure' : ''
  return `quitanda_session=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${age}${secure}`
}
export function sessionToken(request: Request) {
  return request.headers
    .get('cookie')
    ?.match(/(?:^|;\s*)quitanda_session=([a-f0-9]{64})(?:;|$)/)?.[1]
}
export async function authenticate(request: Request, db: D1Database): Promise<User> {
  const value = sessionToken(request)
  if (!value) throw new HttpError(401, 'Entre na sua conta para continuar.')
  const now = Date.now()
  const hash = digest(value)
  const user = await db
    .prepare(
      'SELECT u.id,u.name,u.email,u.email_verified_at,s.expires_at,s.created_at FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>? AND (s.created_at IS NULL OR s.created_at>?)',
    )
    .bind(hash, now, now - SESSION_MAX)
    .first<
      User & { email_verified_at: string | null; expires_at: number; created_at: number | null }
    >()
  if (!user) throw new HttpError(401, 'Sua sessão expirou. Entre novamente.')
  const { email_verified_at, expires_at, created_at, ...rest } = user
  const renewed = Math.min(now + SESSION_IDLE, (created_at ?? now) + SESSION_MAX)
  if (renewed - expires_at >= SESSION_TOUCH)
    await db
      .prepare('UPDATE sessions SET expires_at=? WHERE token_hash=?')
      .bind(renewed, hash)
      .run()
  return { ...rest, email_verified: !!email_verified_at }
}
