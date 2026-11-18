import { timingSafeEqual } from 'node:crypto'
import { type AuthorizedContext, type Env, json } from '../http'
import { readBody, text } from '../validation'
import { HttpError } from '../errors'
import { rateLimit } from '../auth'
import { MEU_PLUGGY_ID, PluggyError } from '../banking/pluggy'
import {
  checkItem,
  configured,
  demo,
  meuPluggyAllowed,
  ownedConnection,
  pollConnections,
  provider,
  purgeConnectionData,
  sandbox,
  syncConnection,
} from '../banking/service'
import { audit, errorDetail, itemConsentExpiry, itemProducts } from '../banking/audit'

export async function bankingRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { db, env, path, method, user, request, url } = context
  if (!path.startsWith('/api/banking/')) return
  try {
    if (path === '/api/banking/status' && method === 'GET')
      return json({ configured: configured(env), sandbox: sandbox(env), provider: 'pluggy' })
    if (path === '/api/banking/connections' && method === 'GET') {
      const connections = (
        await db
          .prepare(
            'SELECT id,connector_name,status,last_synced_at,created_at,consent_granted_at,consent_expires_at,products FROM bank_connections WHERE owner_id=? AND disconnected_at IS NULL ORDER BY created_at',
          )
          .bind(user.id)
          .all<{ id: string; products: string }>()
      ).results.map((row) => ({ ...row, products: JSON.parse(row.products) as string[] }))
      const accounts = (
        await db
          .prepare(
            'SELECT a.id,a.connection_id,a.name,a.type,a.currency,a.balance,a.number_masked,NULL AS space_id FROM bank_accounts a JOIN bank_connections c ON c.id=a.connection_id WHERE a.owner_id=? AND c.disconnected_at IS NULL AND a.active=1',
          )
          .bind(user.id)
          .all<{ connection_id: string }>()
      ).results
      const retained = (
        await db
          .prepare(
            'SELECT c.id,c.connector_name,c.status,c.last_synced_at,c.created_at,c.consent_granted_at,c.consent_expires_at,c.products,c.disconnected_at FROM bank_connections c WHERE c.owner_id=? AND c.disconnected_at IS NOT NULL AND EXISTS(SELECT 1 FROM bank_accounts a WHERE a.connection_id=c.id AND a.active=1) ORDER BY c.disconnected_at DESC',
          )
          .bind(user.id)
          .all<{ id: string; products: string }>()
      ).results.map((row) => ({ ...row, products: JSON.parse(row.products) as string[] }))
      const retainedAccounts = (
        await db
          .prepare(
            'SELECT a.id,a.connection_id,a.name,a.type,a.currency,a.balance,a.number_masked,NULL AS space_id FROM bank_accounts a JOIN bank_connections c ON c.id=a.connection_id WHERE a.owner_id=? AND c.disconnected_at IS NOT NULL AND a.active=1',
          )
          .bind(user.id)
          .all<{ connection_id: string }>()
      ).results
      return json({
        connections: connections.map((row) => ({
          ...row,
          accounts: accounts.filter((account) => account.connection_id === row.id),
        })),
        retained: retained.map((row) => ({
          ...row,
          accounts: retainedAccounts.filter((account) => account.connection_id === row.id),
        })),
      })
    }
    if (path === '/api/banking/audit' && method === 'GET') {
      const events = await db
        .prepare(
          'SELECT id,connection_id,institution,action,scope,result,detail,created_at FROM audit_events WHERE owner_id=? ORDER BY created_at DESC LIMIT 200',
        )
        .bind(user.id)
        .all<{ scope: string }>()
      return json({
        events: events.results.map((row) => ({
          ...row,
          scope: JSON.parse(row.scope) as string[],
        })),
      })
    }
    if (path === '/api/banking/connect-token' && method === 'POST') {
      const body = await readBody(request)
      const connection =
        body.connection_id === undefined
          ? null
          : await ownedConnection(db, text(body, 'connection_id', 128), user.id)
      await rateLimit(db, `bank-token:${user.id}`, 10, 60)
      const client = provider(env)
      if (connection) checkItem(await client.getItem(connection.item_id), user.id, env)
      const connectors = (await client.listConnectors(sandbox(env))).filter(
        (row) =>
          (!demo(env) || row.isSandbox) &&
          (row.id !== MEU_PLUGGY_ID || meuPluggyAllowed(env, user.email, user.email_verified)),
      )
      if (!connectors.length)
        throw new HttpError(503, 'Nenhuma instituição de Open Finance disponível neste ambiente.')
      const token = await client.createConnectToken(user.id, connection?.item_id)
      return json({
        ...token,
        sandbox: sandbox(env),
        ...(connection ? { itemId: connection.item_id } : {}),
        connectorIds: connectors.map((row) => row.id),
      })
    }
    const review = path.match(/^\/api\/banking\/items\/([a-zA-Z0-9_-]{1,128})(\/reject)?$/)
    if (review) {
      await rateLimit(db, `bank-review:${user.id}`, 20, 60)
      const item = await provider(env).getItem(review[1])
      try {
        checkItem(item, user.id, env)
        if (
          item.connector.id === MEU_PLUGGY_ID &&
          !meuPluggyAllowed(env, user.email, user.email_verified)
        )
          throw new HttpError(403, 'Esta instituição não está disponível para a sua conta.')
      } catch (error) {
        await audit(db, {
          ownerId: user.id,
          institution: item.connector?.name,
          action: 'denied',
          result: 'denied',
          detail: errorDetail(error),
        })
        throw error
      }
      const existing = await db
        .prepare('SELECT id FROM bank_connections WHERE item_id=? AND owner_id=?')
        .bind(item.id, user.id)
        .first()
      if (method === 'GET' && !review[2])
        return json({
          institution: item.connector.name,
          products: itemProducts(item),
          consentExpiresAt: itemConsentExpiry(item),
          reconnect: !!existing,
        })
      if (method === 'POST' && review[2] && !existing) {
        try {
          await provider(env).deleteItem(item.id)
        } catch (error) {
          if (!(error instanceof PluggyError) || error.providerStatus !== 404) throw error
        }
        await audit(db, {
          ownerId: user.id,
          institution: item.connector.name,
          action: 'revoke',
          scope: itemProducts(item),
          result: 'ok',
          detail: 'Compartilhamento recusado na confirmação; consentimento revogado.',
        })
        return json({ ok: true })
      }
    }
    if (path === '/api/banking/connections' && method === 'POST') {
      const body = await readBody(request)
      const itemId = text(body, 'item_id', 128)
      if (!/^[a-zA-Z0-9_-]+$/.test(itemId)) throw new HttpError(400, 'Conexão inválida.')
      await rateLimit(db, `bank-claim:${user.id}`, 10, 60)
      const item = await provider(env).getItem(itemId)
      try {
        checkItem(item, user.id, env)
        if (
          item.connector.id === MEU_PLUGGY_ID &&
          !meuPluggyAllowed(env, user.email, user.email_verified)
        )
          throw new HttpError(403, 'Esta instituição não está disponível para a sua conta.')
      } catch (error) {
        await audit(db, {
          ownerId: user.id,
          institution: item.connector?.name,
          action: 'denied',
          scope: itemProducts(item),
          result: 'denied',
          detail: errorDetail(error),
        })
        throw error
      }
      const existing = await db
        .prepare('SELECT id,owner_id,disconnected_at FROM bank_connections WHERE item_id=?')
        .bind(itemId)
        .first<{ id: string; owner_id: string; disconnected_at: string | null }>()
      if (existing && (existing.owner_id !== user.id || existing.disconnected_at))
        throw new HttpError(409, 'Crie uma nova conexão pelo banco.')
      if (!existing && body.confirmed !== true)
        throw new HttpError(
          400,
          'Confirme o compartilhamento na Quitanda antes de ativar a conexão.',
        )
      const connectionId = existing?.id ?? crypto.randomUUID()
      // Unique item_id plus the remote clientUserId prevent claiming another user's consent.
      await db
        .prepare(
          'INSERT INTO bank_connections(id,owner_id,item_id,connector_name,status) VALUES (?,?,?,?,?) ON CONFLICT(item_id) DO NOTHING',
        )
        .bind(connectionId, user.id, itemId, item.connector.name.slice(0, 160), item.status)
        .run()
      const connection = await ownedConnection(db, connectionId, user.id)
      if (!existing)
        await audit(db, {
          ownerId: user.id,
          connectionId,
          institution: item.connector.name,
          action: 'connect',
          scope: itemProducts(item),
          result: 'ok',
          detail: 'Consentimento concedido no banco e confirmado na Quitanda.',
        })
      return json({ id: connection.id, ...(await syncConnection(env, connection)) }, 201)
    }
    const retainedMatch = path.match(/^\/api\/banking\/connections\/([^/]+)\/purge$/)
    if (retainedMatch && method === 'POST') {
      await rateLimit(db, `bank-purge:${user.id}`, 10, 60)
      const connection = await db
        .prepare(
          'SELECT id,connector_name FROM bank_connections WHERE id=? AND owner_id=? AND disconnected_at IS NOT NULL',
        )
        .bind(retainedMatch[1], user.id)
        .first<{ id: string; connector_name: string }>()
      if (!connection) throw new HttpError(404, 'Conexão encerrada não encontrada.')
      const purged = await purgeConnectionData(db, connection.id, user.id)
      await audit(db, {
        ownerId: user.id,
        connectionId: connection.id,
        institution: connection.connector_name,
        action: 'purge',
        result: 'ok',
        detail: `${purged.accounts} conta(s) e ${purged.entries} lançamento(s) apagados a pedido do titular.`,
      })
      return json({ ok: true, purged })
    }
    const match = path.match(/^\/api\/banking\/connections\/([^/]+)(\/sync)?$/)
    if (match) {
      const connection = await ownedConnection(db, match[1], user.id).catch(async (error) => {
        await audit(db, {
          ownerId: user.id,
          action: 'denied',
          result: 'denied',
          detail: 'Tentativa de acessar uma conexão inexistente ou de outra pessoa.',
        })
        throw error
      })
      if (method === 'POST' && match[2]) {
        await rateLimit(db, `bank-sync:${user.id}`, 6, 60)
        return json(await syncConnection(env, connection))
      }
      if (method === 'DELETE' && !match[2]) {
        // Fence sync before revoking the consent; an in-flight writer must finish first.
        const lock = crypto.randomUUID()
        const result = await db
          .prepare(
            'UPDATE bank_connections SET lock_token=?,lock_until=? WHERE id=? AND lock_until<? AND disconnected_at IS NULL',
          )
          .bind(lock, Date.now() + 60_000, connection.id, Date.now())
          .run()
        if (!result.meta.changes)
          throw new HttpError(409, 'Aguarde a atualização terminar antes de desconectar.')
        try {
          try {
            await provider(env).deleteItem(connection.item_id)
          } catch (error) {
            if (!(error instanceof PluggyError) || error.providerStatus !== 404) throw error
          }
          await db
            .prepare(
              "UPDATE bank_connections SET disconnected_at=?,status='DISCONNECTED' WHERE id=? AND lock_token=?",
            )
            .bind(new Date().toISOString(), connection.id, lock)
            .run()
          const keep = url.searchParams.get('keep') === '1'
          const event = {
            ownerId: user.id,
            connectionId: connection.id,
            institution: connection.connector_name,
          }
          await audit(db, {
            ...event,
            action: 'revoke',
            result: 'ok',
            detail: keep
              ? 'Consentimento revogado no provedor. O titular escolheu manter os dados importados.'
              : 'Consentimento revogado no provedor.',
          })
          if (!keep) {
            const purged = await purgeConnectionData(db, connection.id, user.id)
            await audit(db, {
              ...event,
              action: 'purge',
              result: 'ok',
              detail: `${purged.accounts} conta(s) e ${purged.entries} lançamento(s) apagados.`,
            })
            return json({ ok: true, purged })
          }
          return json({ ok: true })
        } finally {
          await db
            .prepare(
              'UPDATE bank_connections SET lock_token=NULL,lock_until=0 WHERE id=? AND lock_token=?',
            )
            .bind(connection.id, lock)
            .run()
        }
      }
    }
    throw new HttpError(404, 'Rota bancária não encontrada.')
  } catch (error) {
    if (error instanceof PluggyError) throw new HttpError(error.status, error.message)
    throw error
  }
}

/** Pluggy webhooks use a configured custom header, not an invented HMAC scheme. */
export async function bankingWebhook(request: Request, env: Env, execution: ExecutionContext) {
  if (request.method !== 'POST') throw new HttpError(405, 'Método não permitido.')
  const secret = env.PLUGGY_WEBHOOK_SECRET
  if (!secret || secret.length < 32) throw new HttpError(503, 'Webhook não configurado.')
  const expected = new TextEncoder().encode(`Bearer ${secret}`)
  const actual = new TextEncoder().encode(request.headers.get('authorization') ?? '')
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    throw new HttpError(401, 'Webhook não autorizado.')
  const body = await readBody(request)
  const event = text(body, 'event', 80)
  const eventId = text(body, 'eventId', 128)
  if (!/^(item|transactions)\/[a-z_]+$/.test(event)) return json({ accepted: true }, 202)
  const itemId = text(body, 'itemId', 128)
  if (!/^[a-zA-Z0-9_-]+$/.test(itemId)) throw new HttpError(400, 'Conexão inválida.')
  // The event payload never supplies ownership, amounts, URLs or account data.
  const connection = await env.DB.prepare(
    'SELECT id FROM bank_connections WHERE item_id=? AND disconnected_at IS NULL',
  )
    .bind(itemId)
    .first()
  if (connection) {
    const result = await env.DB.prepare(
      'INSERT INTO bank_webhook_events(event_id,created_at) VALUES (?,?) ON CONFLICT(event_id) DO NOTHING',
    )
      .bind(eventId, Date.now())
      .run()
    if (result.meta.changes) execution.waitUntil(pollConnections(env, itemId))
  }
  return json({ accepted: true }, 202)
}
