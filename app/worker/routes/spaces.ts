import { digest, rateLimit, token } from '../auth'
import { HttpError } from '../errors'
import { type AuthorizedContext, json, id } from '../http'
import { readBody, text } from '../validation'
import { getSession } from '../session'
export async function spaceRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { request, db, path, method, user, session } = context
  if (path === '/api/spaces' && method === 'POST') {
    if (session.space) throw new HttpError(409, 'Você já participa de uma banca.')
    const body = await readBody(request)
    const space = { id: id(), name: text(body, 'name', 80), owner_id: user.id }
    await db.batch([
      db
        .prepare('INSERT INTO spaces(id,owner_id,name) VALUES (?,?,?)')
        .bind(space.id, user.id, space.name),
      db
        .prepare("INSERT INTO members(space_id,user_id,role) VALUES (?,?,'owner')")
        .bind(space.id, user.id),
    ])
    return json(await getSession(db, user), 201)
  }
  if (path === '/api/spaces/share' && method === 'PATCH') {
    if (!session.space) throw new HttpError(409, 'Crie ou entre em uma banca primeiro.')
    const body = await readBody(request)
    if (typeof body.share !== 'boolean')
      throw new HttpError(400, 'Informe se a banca fica visível.')
    await db
      .prepare('UPDATE members SET share_personal=? WHERE space_id=? AND user_id=?')
      .bind(body.share ? 1 : 0, session.space.id, user.id)
      .run()
    return json(await getSession(db, user))
  }
  if (path === '/api/invites' && method === 'POST') {
    if (!session.space) throw new HttpError(409, 'Crie sua banca primeiro.')
    await rateLimit(db, `invite:${user.id}`, 10, 3600)
    const value = token()
    const expiresAt = Date.now() + 7 * 86400000
    await db
      .prepare(
        'INSERT INTO invites(id,space_id,token_hash,created_by,expires_at) VALUES (?,?,?,?,?)',
      )
      .bind(id(), session.space.id, digest(value), user.id, expiresAt)
      .run()
    return json({ token: value, expiresAt }, 201)
  }
  if (path === '/api/invites/accept' && method === 'POST') {
    if (session.space)
      throw new HttpError(
        409,
        'Você já participa de uma banca. Use uma conta que ainda não participa.',
      )
    const body = await readBody(request)
    const value = text(body, 'token', 64, 64)
    const invitation = await db
      .prepare(
        'SELECT id,space_id FROM invites WHERE token_hash=? AND expires_at>? AND accepted_by IS NULL',
      )
      .bind(digest(value), Date.now())
      .first<{ id: string; space_id: string }>()
    if (!invitation) throw new HttpError(400, 'Convite inválido, já utilizado ou expirado.')
    const result = await db.batch([
      db
        .prepare(
          "INSERT INTO members(space_id,user_id,role) SELECT space_id,?,'member' FROM invites WHERE id=? AND accepted_by IS NULL AND expires_at>?",
        )
        .bind(user.id, invitation.id, Date.now()),
      db
        .prepare(
          'UPDATE invites SET accepted_by=? WHERE id=? AND accepted_by IS NULL AND EXISTS(SELECT 1 FROM members WHERE user_id=? AND space_id=invites.space_id)',
        )
        .bind(user.id, invitation.id, user.id),
    ])
    if (!result[0].meta.changes) throw new HttpError(409, 'Esse convite já foi utilizado.')
    return json(await getSession(db, user))
  }
}
