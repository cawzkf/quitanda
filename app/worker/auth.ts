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
export function sessionCookie(request: Request, value: string, age = 60 * 60 * 24 * 14) {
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
  const user = await db
    .prepare(
      'SELECT u.id,u.name,u.email,u.email_verified_at FROM users u JOIN sessions s ON s.user_id=u.id WHERE s.token_hash=? AND s.expires_at>?',
    )
    .bind(digest(value), Date.now())
    .first<User & { email_verified_at: string | null }>()
  if (!user) throw new HttpError(401, 'Sua sessão expirou. Entre novamente.')
  const { email_verified_at, ...rest } = user
  return { ...rest, email_verified: !!email_verified_at }
}
