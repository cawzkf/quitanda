import {
  digest,
  hashPassword,
  rateLimit,
  sessionCookie,
  sessionToken,
  verifyPassword,
} from '../auth'
import { HttpError } from '../errors'
import { type HttpContext, type AuthorizedContext, type Env, json, id } from '../http'
import { sendVerification } from './email'
import { credentials, passwordValue, readBody, text } from '../validation'
import { getSession, newSession } from '../session'
import type { User } from '../../shared/types'
export async function publicAuth(context: HttpContext, env?: Env): Promise<Response | undefined> {
  const { request, db, path, method, url } = context
  if ((path === '/api/auth/register' || path === '/api/auth/login') && method === 'POST') {
    const body = await readBody(request)
    const { email, password } = credentials(body)
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
    await rateLimit(db, `auth-ip:${digest(ip)}`, 40)
    await rateLimit(db, `auth-email:${digest(email)}`, 15)
    if (path.endsWith('/register')) {
      const name = text(body, 'name', 80, 2)
      const exists = await db.prepare('SELECT id FROM users WHERE email=?').bind(email).first()
      if (exists)
        throw new HttpError(409, 'Não foi possível criar a conta com esse e-mail. Tente entrar.')
      const user = { id: id(), email, name }
      const passwordHash = await hashPassword(password)
      await db
        .prepare('INSERT INTO users(id,email,name,password_hash) VALUES (?,?,?,?)')
        .bind(user.id, email, name, passwordHash)
        .run()
      if (env) await sendVerification(db, env, url, user).catch(() => false)
      return json(
        await getSession(db, { ...user, email_verified: false }),
        201,
        await newSession(db, user.id, request),
      )
    }
    const stored = await db
      .prepare('SELECT id,name,email,password_hash,email_verified_at FROM users WHERE email=?')
      .bind(email)
      .first<User & { password_hash: string; email_verified_at: string | null }>()
    // Derive a hash for unknown accounts too, avoiding a fast account-enumeration path.
    const valid = stored
      ? await verifyPassword(password, stored.password_hash)
      : (await hashPassword(password), false)
    if (!stored || !valid) throw new HttpError(401, 'E-mail ou senha incorretos.')
    if (stored.password_hash.split(':').length === 3)
      await db
        .prepare('UPDATE users SET password_hash=? WHERE id=? AND password_hash=?')
        .bind(await hashPassword(password), stored.id, stored.password_hash)
        .run()
    return json(
      await getSession(db, {
        id: stored.id,
        name: stored.name,
        email: stored.email,
        email_verified: !!stored.email_verified_at,
      }),
      200,
      await newSession(db, stored.id, request),
    )
  }
}
export async function accountRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { request, db, path, method, user, session } = context
  if (path === '/api/auth/session' && method === 'GET') return json(session)
  if (path === '/api/auth/logout' && method === 'POST') {
    const current = sessionToken(request)
    if (current)
      await db.prepare('DELETE FROM sessions WHERE token_hash=?').bind(digest(current)).run()
    return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) })
  }
  if (path === '/api/privacy' && method === 'GET') {
    const row = await db
      .prepare('SELECT purge_on_expiry FROM users WHERE id=?')
      .bind(user.id)
      .first<{ purge_on_expiry: number }>()
    return json({ purge_on_expiry: row?.purge_on_expiry === 1 })
  }
  if (path === '/api/privacy' && method === 'PATCH') {
    const body = await readBody(request)
    if (typeof body.purge_on_expiry !== 'boolean')
      throw new HttpError(400, 'Informe a preferência de apagamento.')
    await db
      .prepare('UPDATE users SET purge_on_expiry=? WHERE id=?')
      .bind(body.purge_on_expiry ? 1 : 0, user.id)
      .run()
    return json({ purge_on_expiry: body.purge_on_expiry })
  }
  if (path === '/api/profile' && method === 'PATCH') {
    const body = await readBody(request)
    const name = text(body, 'name', 80, 2)
    await db.prepare('UPDATE users SET name=? WHERE id=?').bind(name, user.id).run()
    return json({ ...user, name })
  }
  if (path === '/api/password' && method === 'POST') {
    const body = await readBody(request)
    const password = passwordValue(body, 'password')
    const current = passwordValue(body, 'currentPassword')
    const record = await db
      .prepare('SELECT password_hash FROM users WHERE id=?')
      .bind(user.id)
      .first<{ password_hash: string }>()
    await rateLimit(db, `password:${user.id}`, 10)
    if (!(await verifyPassword(current, record!.password_hash)))
      throw new HttpError(400, 'Senha atual incorreta.')
    await db.batch([
      db
        .prepare('UPDATE users SET password_hash=? WHERE id=?')
        .bind(await hashPassword(password), user.id),
      db.prepare('DELETE FROM sessions WHERE user_id=?').bind(user.id),
    ])
    return json({ ok: true }, 200, await newSession(db, user.id, request))
  }
}
