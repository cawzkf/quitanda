import { digest, hashPassword, rateLimit } from '../auth'
import { HttpError } from '../errors'
import { type AuthorizedContext, type Env, type HttpContext, json } from '../http'
import { passwordValue, readBody } from '../validation'
import {
  consumeEmailToken,
  issueEmailToken,
  resetEmail,
  sendMail,
  verificationEmail,
} from '../mail'

const link = (url: URL, page: string, value: string) => `${url.origin}/#/${page}?token=${value}`

/** Sends the confirmation link; used right after registration and on request. */
export async function sendVerification(
  db: D1Database,
  env: Env,
  url: URL,
  user: { id: string; name: string; email: string },
) {
  const value = await issueEmailToken(db, user.id, 'verify')
  const target = link(url, 'confirmar-email', value)
  return sendMail(env, { to: user.email, ...verificationEmail(user.name, target) }, target)
}

export async function emailPublic(context: HttpContext, env: Env): Promise<Response | undefined> {
  const { request, db, path, method, url } = context
  if (method !== 'POST') return
  if (path === '/api/auth/verify-email') {
    const body = await readBody(request)
    const userId = await consumeEmailToken(db, body.token, 'verify')
    if (!userId) throw new HttpError(400, 'Este link expirou ou já foi usado. Peça um novo.')
    await db
      .prepare('UPDATE users SET email_verified_at=COALESCE(email_verified_at,?) WHERE id=?')
      .bind(new Date().toISOString(), userId)
      .run()
    return json({ ok: true })
  }
  if (path === '/api/auth/forgot-password') {
    const body = await readBody(request)
    const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)
      throw new HttpError(400, 'Informe um e-mail válido.')
    const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
    await rateLimit(db, `forgot-ip:${digest(ip)}`, 20)
    await rateLimit(db, `forgot-email:${digest(email)}`, 5)
    const user = await db
      .prepare('SELECT id,name,email FROM users WHERE email=?')
      .bind(email)
      .first<{ id: string; name: string; email: string }>()
    if (user) {
      const value = await issueEmailToken(db, user.id, 'reset')
      const target = link(url, 'redefinir-senha', value)
      await sendMail(env, { to: user.email, ...resetEmail(user.name, target) }, target)
    }
    // Same answer whether or not the account exists, so the form can't reveal who has one.
    return json({ ok: true })
  }
  if (path === '/api/auth/reset-password') {
    const body = await readBody(request)
    const password = passwordValue(body, 'password')
    const userId = await consumeEmailToken(db, body.token, 'reset')
    if (!userId) throw new HttpError(400, 'Este link expirou ou já foi usado. Peça um novo.')
    await db.batch([
      db
        .prepare(
          'UPDATE users SET password_hash=?,email_verified_at=COALESCE(email_verified_at,?) WHERE id=?',
        )
        .bind(await hashPassword(password), new Date().toISOString(), userId),
      db.prepare('DELETE FROM sessions WHERE user_id=?').bind(userId),
    ])
    return json({ ok: true })
  }
}

export async function emailRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { db, env, path, method, user, url } = context
  if (path !== '/api/auth/resend-verification' || method !== 'POST') return
  if (user.email_verified) return json({ ok: true, alreadyVerified: true })
  await rateLimit(db, `verify-send:${user.id}`, 5)
  await sendVerification(db, env, url, user)
  return json({ ok: true })
}
