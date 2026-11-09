import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type AuthenticatorTransportFuture,
  type RegistrationResponseJSON,
} from '@simplewebauthn/server'
import { isoBase64URL, isoUint8Array } from '@simplewebauthn/server/helpers'
import { digest, rateLimit } from '../auth'
import { HttpError } from '../errors'
import { type AuthorizedContext, type HttpContext, id, json } from '../http'
import { readBody } from '../validation'
import { getSession, newSession } from '../session'
import type { User } from '../../shared/types'

const CHALLENGE_TTL = 5 * 60_000

/** WebAuthn binds a passkey to a host name; browsers refuse IP addresses as relying party. */
function relyingParty(url: URL) {
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(url.hostname) || url.hostname.includes(':'))
    throw new HttpError(
      400,
      `Passkeys precisam de um endereço com nome. Abra o Quitanda por ${url.protocol}//localhost${url.port ? `:${url.port}` : ''}.`,
    )
  return { rpID: url.hostname, origin: url.origin }
}

async function saveChallenge(db: D1Database, challenge: string, userId: string | null) {
  const challengeId = id()
  await db.batch([
    db.prepare('DELETE FROM webauthn_challenges WHERE expires_at<?').bind(Date.now()),
    db
      .prepare('INSERT INTO webauthn_challenges(id,user_id,challenge,expires_at) VALUES (?,?,?,?)')
      .bind(challengeId, userId, challenge, Date.now() + CHALLENGE_TTL),
  ])
  return challengeId
}

/** Single use: the challenge is deleted as it is read. */
async function takeChallenge(db: D1Database, challengeId: unknown, userId: string | null) {
  if (typeof challengeId !== 'string' || challengeId.length > 64)
    throw new HttpError(400, 'Tente novamente.')
  const row = await db
    .prepare('DELETE FROM webauthn_challenges WHERE id=? RETURNING user_id,challenge,expires_at')
    .bind(challengeId)
    .first<{ user_id: string | null; challenge: string; expires_at: number }>()
  if (!row || row.expires_at < Date.now() || row.user_id !== userId)
    throw new HttpError(400, 'A confirmação expirou. Tente novamente.')
  return row.challenge
}

function deviceName(request: Request) {
  const agent = request.headers.get('user-agent') ?? ''
  const device = /iPhone|iPad/.test(agent)
    ? 'iPhone'
    : /Android/.test(agent)
      ? 'Android'
      : /Mac OS X/.test(agent)
        ? 'Mac'
        : /Windows/.test(agent)
          ? 'Windows'
          : 'Este aparelho'
  const browser = /Edg\//.test(agent)
    ? 'Edge'
    : /Firefox\//.test(agent)
      ? 'Firefox'
      : /Chrome\//.test(agent)
        ? 'Chrome'
        : /Safari\//.test(agent)
          ? 'Safari'
          : ''
  return browser ? `${device} · ${browser}` : device
}

export async function passkeyPublic(context: HttpContext): Promise<Response | undefined> {
  const { request, db, path, method, url } = context
  if (method !== 'POST' || !path.startsWith('/api/passkeys/login/')) return
  const { rpID, origin } = relyingParty(url)
  const ip = request.headers.get('CF-Connecting-IP') ?? 'local'
  await rateLimit(db, `passkey-ip:${digest(ip)}`, 40)
  if (path === '/api/passkeys/login/options') {
    const options = await generateAuthenticationOptions({ rpID, userVerification: 'required' })
    return json({ options, challengeId: await saveChallenge(db, options.challenge, null) })
  }
  if (path === '/api/passkeys/login/verify') {
    const body = await readBody(request)
    const expectedChallenge = await takeChallenge(db, body.challengeId, null)
    const response = body.response as AuthenticationResponseJSON
    if (!response || typeof response.id !== 'string')
      throw new HttpError(400, 'Não foi possível confirmar a passkey.')
    const stored = await db
      .prepare(
        'SELECT p.id,p.public_key,p.counter,p.transports,u.id AS user_id,u.name,u.email FROM passkeys p JOIN users u ON u.id=p.user_id WHERE p.id=?',
      )
      .bind(response.id)
      .first<{
        id: string
        public_key: string
        counter: number
        transports: string
        user_id: string
        name: string
        email: string
      }>()
    if (!stored)
      throw new HttpError(401, 'Essa passkey não está cadastrada. Entre com e-mail e senha.')
    const result = await verifyAuthenticationResponse({
      response,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
      credential: {
        id: stored.id,
        publicKey: isoBase64URL.toBuffer(stored.public_key),
        counter: stored.counter,
        transports: JSON.parse(stored.transports) as AuthenticatorTransportFuture[],
      },
    }).catch(() => ({ verified: false as const, authenticationInfo: undefined }))
    if (!result.verified) throw new HttpError(401, 'Não foi possível confirmar a passkey.')
    await db
      .prepare('UPDATE passkeys SET counter=?,last_used_at=? WHERE id=?')
      .bind(result.authenticationInfo.newCounter, new Date().toISOString(), stored.id)
      .run()
    const user: User = { id: stored.user_id, name: stored.name, email: stored.email }
    return json(await getSession(db, user), 200, await newSession(db, user.id, request))
  }
}

export async function passkeyRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { request, db, path, method, url, user } = context
  if (path === '/api/passkeys' && method === 'GET') {
    const rows = await db
      .prepare(
        'SELECT id,name,created_at,last_used_at FROM passkeys WHERE user_id=? ORDER BY created_at',
      )
      .bind(user.id)
      .all()
    return json(rows.results)
  }
  if (path === '/api/passkeys/register/options' && method === 'POST') {
    const { rpID } = relyingParty(url)
    await rateLimit(db, `passkey-register:${user.id}`, 20)
    const existing = await db
      .prepare('SELECT id,transports FROM passkeys WHERE user_id=?')
      .bind(user.id)
      .all<{ id: string; transports: string }>()
    const options = await generateRegistrationOptions({
      rpName: 'Quitanda',
      rpID,
      userName: user.email,
      userDisplayName: user.name,
      userID: isoUint8Array.fromUTF8String(user.id),
      attestationType: 'none',
      excludeCredentials: existing.results.map((row) => ({
        id: row.id,
        transports: JSON.parse(row.transports) as AuthenticatorTransportFuture[],
      })),
      authenticatorSelection: { residentKey: 'required', userVerification: 'required' },
    })
    return json({ options, challengeId: await saveChallenge(db, options.challenge, user.id) })
  }
  if (path === '/api/passkeys/register/verify' && method === 'POST') {
    const { rpID, origin } = relyingParty(url)
    const body = await readBody(request)
    const expectedChallenge = await takeChallenge(db, body.challengeId, user.id)
    const result = await verifyRegistrationResponse({
      response: body.response as RegistrationResponseJSON,
      expectedChallenge,
      expectedOrigin: origin,
      expectedRPID: rpID,
      requireUserVerification: true,
    }).catch(() => ({ verified: false as const, registrationInfo: undefined }))
    if (!result.verified || !result.registrationInfo)
      throw new HttpError(400, 'Não foi possível cadastrar a passkey. Tente novamente.')
    const { credential } = result.registrationInfo
    await db
      .prepare(
        'INSERT INTO passkeys(id,user_id,public_key,counter,transports,name) VALUES (?,?,?,?,?,?)',
      )
      .bind(
        credential.id,
        user.id,
        isoBase64URL.fromBuffer(credential.publicKey),
        credential.counter,
        JSON.stringify(credential.transports ?? []),
        deviceName(request),
      )
      .run()
    return json({ ok: true }, 201)
  }
  const match = path.match(/^\/api\/passkeys\/([A-Za-z0-9_-]{1,512})$/)
  if (match && method === 'DELETE') {
    await db.prepare('DELETE FROM passkeys WHERE id=? AND user_id=?').bind(match[1], user.id).run()
    return json({ ok: true })
  }
}
