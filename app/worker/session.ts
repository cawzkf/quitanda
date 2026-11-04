import type { User, Session, Member, Space } from '../shared/types'
import { token, digest, sessionCookie } from './auth'
export async function getSession(db: D1Database, user: User): Promise<Session> {
  const space = await db
    .prepare('SELECT s.* FROM spaces s JOIN members m ON m.space_id=s.id WHERE m.user_id=?')
    .bind(user.id)
    .first<Space>()
  const members = space
    ? (
        await db
          .prepare(
            'SELECT u.id,u.name,u.email,m.role FROM users u JOIN members m ON m.user_id=u.id WHERE m.space_id=? ORDER BY m.role DESC,u.name',
          )
          .bind(space.id)
          .all<Member>()
      ).results
    : []
  return { user, space, members }
}
export async function newSession(db: D1Database, userId: string, request: Request) {
  const value = token()
  await db.batch([
    db.prepare('DELETE FROM sessions WHERE expires_at<?').bind(Date.now()),
    db.prepare('DELETE FROM rate_limits WHERE expires_at<?').bind(Math.floor(Date.now() / 1000)),
    db
      .prepare('INSERT INTO sessions(token_hash,user_id,expires_at) VALUES (?,?,?)')
      .bind(digest(value), userId, Date.now() + 14 * 86400000),
  ])
  return { 'Set-Cookie': sessionCookie(request, value) }
}
