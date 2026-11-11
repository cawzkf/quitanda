import { rateLimit, sessionCookie, verifyPassword } from '../auth'
import { HttpError } from '../errors'
import { type AuthorizedContext, type Env, json } from '../http'
import { passwordValue, readBody } from '../validation'
import { PluggyError } from '../banking/pluggy'
import { provider } from '../banking/service'
import { audit } from '../banking/audit'

/**
 * Deletes a person's account and data (LGPD art. 18). Bank consents are revoked first, so a provider
 * failure aborts before anything is erased. A shared space passes to another member when there is
 * one; otherwise it is deleted with its records. The audit trail is append-only and keeps only ids.
 */
export async function deleteAccount(db: D1Database, env: Env, userId: string) {
  const connections = (
    await db
      .prepare(
        'SELECT id,item_id,connector_name FROM bank_connections WHERE owner_id=? AND disconnected_at IS NULL',
      )
      .bind(userId)
      .all<{ id: string; item_id: string; connector_name: string }>()
  ).results
  for (const connection of connections) {
    try {
      await provider(env).deleteItem(connection.item_id)
    } catch (error) {
      if (!(error instanceof PluggyError) || error.providerStatus !== 404)
        throw new HttpError(
          502,
          'Não foi possível revogar a conexão bancária agora. Nada foi apagado; tente novamente.',
        )
    }
  }
  const lonely = `SELECT s.id FROM spaces s WHERE s.owner_id=? AND NOT EXISTS(SELECT 1 FROM members m WHERE m.space_id=s.id AND m.user_id<>?)`
  const inLonely = (column: string) => `${column} IN (${lonely})`
  await audit(db, {
    ownerId: userId,
    action: 'purge',
    result: 'ok',
    detail: `Conta excluída pelo titular; ${connections.length} conexão(ões) revogada(s).`,
  })
  await db.batch([
    db
      .prepare(
        `UPDATE spaces SET owner_id=(SELECT m.user_id FROM members m WHERE m.space_id=spaces.id AND m.user_id<>? ORDER BY m.rowid LIMIT 1) WHERE owner_id=? AND EXISTS(SELECT 1 FROM members m WHERE m.space_id=spaces.id AND m.user_id<>?)`,
      )
      .bind(userId, userId, userId),
    db
      .prepare(
        `UPDATE members SET role='owner' WHERE user_id<>? AND space_id IN (SELECT id FROM spaces) AND user_id=(SELECT owner_id FROM spaces WHERE spaces.id=members.space_id)`,
      )
      .bind(userId),
    db
      .prepare(
        `DELETE FROM card_payments WHERE entry_id IN (SELECT id FROM entries WHERE owner_id=? OR ${inLonely('space_id')}) OR card_id IN (SELECT id FROM cards WHERE owner_id=? OR ${inLonely('space_id')})`,
      )
      .bind(userId, userId, userId, userId, userId, userId),
    db
      .prepare(`DELETE FROM bills WHERE owner_id=? OR ${inLonely('space_id')}`)
      .bind(userId, userId, userId),
    db
      .prepare(`DELETE FROM entries WHERE owner_id=? OR ${inLonely('space_id')}`)
      .bind(userId, userId, userId),
    db
      .prepare(`DELETE FROM cards WHERE owner_id=? OR ${inLonely('space_id')}`)
      .bind(userId, userId, userId),
    db
      .prepare(
        `DELETE FROM settings WHERE subject='user:'||? OR subject IN (SELECT 'space:'||id FROM (${lonely}))`,
      )
      .bind(userId, userId, userId),
    db
      .prepare(
        `DELETE FROM category_limits WHERE subject='user:'||? OR subject IN (SELECT 'space:'||id FROM (${lonely}))`,
      )
      .bind(userId, userId, userId),
    db.prepare(`DELETE FROM spaces WHERE id IN (${lonely})`).bind(userId, userId),
    db.prepare('DELETE FROM bank_accounts WHERE owner_id=?').bind(userId),
    db.prepare('DELETE FROM bank_connections WHERE owner_id=?').bind(userId),
    db.prepare('DELETE FROM messages WHERE user_id=?').bind(userId),
    db.prepare('DELETE FROM chat_vocabulary WHERE user_id=?').bind(userId),
    db.prepare('UPDATE invites SET accepted_by=NULL WHERE accepted_by=?').bind(userId),
    db.prepare('DELETE FROM invites WHERE created_by=?').bind(userId),
    db.prepare('DELETE FROM users WHERE id=?').bind(userId),
  ])
}

export async function accountDeletionRoutes(
  context: AuthorizedContext,
): Promise<Response | undefined> {
  const { request, db, env, path, method, user } = context
  if (path !== '/api/account/delete' || method !== 'POST') return
  const body = await readBody(request)
  const password = passwordValue(body, 'password')
  await rateLimit(db, `account-delete:${user.id}`, 5)
  const record = await db
    .prepare('SELECT password_hash FROM users WHERE id=?')
    .bind(user.id)
    .first<{ password_hash: string }>()
  if (!record || !(await verifyPassword(password, record.password_hash)))
    throw new HttpError(400, 'Senha incorreta.')
  await deleteAccount(db, env, user.id)
  return json({ ok: true }, 200, { 'Set-Cookie': sessionCookie(request, '', 0) })
}
