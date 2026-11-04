import { PluggyClient, PluggyError, type PluggyItem, type PluggyTransaction } from './pluggy.ts'
import type { Env } from '../http'
import { HttpError } from '../errors.ts'
import {
  existingImportIdentities,
  importBase,
  importIdentity,
} from '../../shared/importIdentity.ts'
import type { Entry } from '../../shared/types'
import { todayInManaus } from '../../shared/finance.ts'

export type Connection = {
  id: string
  owner_id: string
  item_id: string
  status: string
  disconnected_at: string | null
}
let cached: { clientId: string; clientSecret: string; client: PluggyClient } | undefined
export const sandbox = (env: Env) => env.PLUGGY_SANDBOX !== 'false'
export const configured = (env: Env) =>
  Boolean(env.PLUGGY_CLIENT_ID?.trim() && env.PLUGGY_CLIENT_SECRET?.trim())
export function provider(env: Env) {
  const clientId = env.PLUGGY_CLIENT_ID ?? ''
  const clientSecret = env.PLUGGY_CLIENT_SECRET ?? ''
  if (!cached || cached.clientId !== clientId || cached.clientSecret !== clientSecret)
    cached = { clientId, clientSecret, client: new PluggyClient({ clientId, clientSecret }) }
  return cached.client
}
export function checkItem(item: PluggyItem, ownerId: string, env: Env) {
  if (item.clientUserId !== ownerId)
    throw new HttpError(403, 'Esta conexão não pertence à sua conta.')
  if (sandbox(env)) {
    if (!item.connector.isSandbox)
      throw new HttpError(
        400,
        'Este ambiente aceita somente instituições fictícias de teste (Sandbox).',
      )
  } else if (item.connector.isSandbox || !item.connector.isOpenFinance) {
    throw new HttpError(
      400,
      'Para contas reais, selecione uma instituição de Open Finance regulado.',
    )
  }
}
export async function ownedConnection(db: D1Database, connectionId: string, ownerId: string) {
  const row = await db
    .prepare('SELECT * FROM bank_connections WHERE id=? AND owner_id=? AND disconnected_at IS NULL')
    .bind(connectionId, ownerId)
    .first<Connection>()
  if (!row) throw new HttpError(404, 'Conexão não encontrada.')
  return row
}
function cents(value: number) {
  const result = Math.round(value * 100)
  if (!Number.isSafeInteger(result) || Math.abs(result) > 100_000_000_000)
    throw new HttpError(502, 'Valor bancário fora do limite suportado.')
  return result
}
export function normalizeTransaction(row: PluggyTransaction, from: string, to: string) {
  if (row.status !== 'POSTED' || row.currencyCode !== 'BRL') return null
  if (!['DEBIT', 'CREDIT'].includes(row.type))
    throw new HttpError(502, 'Tipo de transação bancária não suportado.')
  const date = row.date.slice(0, 10)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
    !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) ||
    new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date
  )
    throw new HttpError(502, 'Data bancária inválida.')
  if (date < from || date > to) return null
  const amount = Math.abs(cents(row.amount))
  if (!amount) return null
  return {
    date,
    amount,
    kind: row.type === 'DEBIT' ? ('expense' as const) : ('income' as const),
    description: row.description.trim().slice(0, 160),
    key: row.providerId ? `provider:${row.providerId}` : `id:${row.id}`,
  }
}

/** Fetch every page before changing balances. A lease fences simultaneous sync/revoke requests. */
export async function syncConnection(
  env: Env,
  connection: Connection,
  client: Pick<PluggyClient, 'getItem' | 'getAccounts' | 'getTransactions'> = provider(env),
) {
  const db = env.DB
  const lock = crypto.randomUUID()
  const acquired = await db
    .prepare(
      'UPDATE bank_connections SET lock_token=?,lock_until=? WHERE id=? AND disconnected_at IS NULL AND lock_until<?',
    )
    .bind(lock, Date.now() + 300_000, connection.id, Date.now())
    .run()
  if (!acquired.meta.changes)
    throw new HttpError(409, 'Esta conexão já está sendo atualizada. Aguarde um instante.')
  try {
    const item = await client.getItem(connection.item_id)
    checkItem(item, connection.owner_id, env)
    if (item.status !== 'UPDATED' || item.executionStatus !== 'SUCCESS') {
      const status = item.status === 'UPDATED' ? 'ERROR' : item.status
      await db
        .prepare('UPDATE bank_connections SET status=? WHERE id=? AND lock_token=?')
        .bind(status, connection.id, lock)
        .run()
      return { imported: 0, updated: 0, status }
    }
    const accounts = await client.getAccounts(item.id)
    if (accounts.length > 12)
      throw new HttpError(422, 'Esta conexão possui mais contas do que o limite desta versão.')
    const to = todayInManaus()
    const start = new Date(`${to}T12:00:00Z`)
    start.setUTCDate(start.getUTCDate() - 119)
    const from = start.toISOString().slice(0, 10)
    const fetched: {
      account: (typeof accounts)[number]
      transactions: ReturnType<typeof normalizeTransaction>[]
    }[] = []
    let count = 0
    // Sequential requests stay within the provider's request budget.
    for (const account of accounts) {
      const transactions =
        account.type === 'BANK' && account.currencyCode === 'BRL'
          ? (await client.getTransactions(account.id, from, to))
              .map((row) => normalizeTransaction(row, from, to))
              .filter((row) => row !== null)
          : []
      count += transactions.length
      if (count > 500)
        throw new HttpError(
          422,
          'Mais de 500 transações no período. A atualização não foi aplicada; importe o extrato por enquanto.',
        )
      fetched.push({ account, transactions })
    }
    const existing = (
      await db
        .prepare(
          'SELECT * FROM entries WHERE owner_id=? AND space_id IS NULL ORDER BY created_at,id',
        )
        .bind(connection.owner_id)
        .all<Entry>()
    ).results
    const savedAccounts = accounts.length
      ? (
          await db
            .prepare(
              `SELECT a.id,a.owner_id,a.connection_id,a.provider_account_id,c.disconnected_at FROM bank_accounts a JOIN bank_connections c ON c.id=a.connection_id WHERE a.provider_account_id IN (${accounts.map(() => '?').join(',')})`,
            )
            .bind(...accounts.map((account) => account.id))
            .all<{
              id: string
              owner_id: string
              connection_id: string
              provider_account_id: string
              disconnected_at: string | null
            }>()
        ).results
      : []
    if (new Set(accounts.map((account) => account.id)).size !== accounts.length)
      throw new HttpError(502, 'O banco retornou contas repetidas. A atualização não foi aplicada.')
    const identities = existingImportIdentities(existing)
    const occupied = new Set(identities.map((row) => row.identity))
    const available = new Map<string, Entry[]>()
    for (const entry of existing.filter((row) => row.import_key && !row.bank_account_id)) {
      const original = identities.find((row) => row.id === entry.id)?.identity
      const base = original ? JSON.stringify(JSON.parse(original).slice(0, -1)) : importBase(entry)
      available.set(base, [...(available.get(base) ?? []), entry])
    }
    const statements: D1PreparedStatement[] = []
    const now = new Date().toISOString()
    const fence =
      'EXISTS(SELECT 1 FROM bank_connections WHERE id=? AND lock_token=? AND disconnected_at IS NULL)'
    statements.push(
      db
        .prepare(`UPDATE bank_accounts SET active=0 WHERE connection_id=? AND ${fence}`)
        .bind(connection.id, connection.id, lock),
    )
    let imported = 0
    let updated = 0
    const writes: Record<string, string | number>[] = []
    for (const { account, transactions } of fetched) {
      const saved = savedAccounts.find((saved) => saved.provider_account_id === account.id)
      if (saved && saved.owner_id !== connection.owner_id)
        throw new HttpError(409, 'Conta bancária já vinculada a outra conexão.')
      if (saved && saved.connection_id !== connection.id) {
        if (!saved.disconnected_at)
          throw new HttpError(409, 'Esta conta já está conectada. Atualize a conexão existente.')
      }
      const accountId = saved?.id ?? crypto.randomUUID()
      const masked = account.number ? `•••• ${account.number.replace(/\D/g, '').slice(-4)}` : '••••'
      statements.push(
        db
          .prepare(
            `INSERT INTO bank_accounts(id,connection_id,owner_id,provider_account_id,name,type,currency,balance,number_masked,last_synced_at,active) SELECT ?,?,?,?,?,?,?,?,?,?,1 WHERE ${fence} ON CONFLICT(provider_account_id) DO UPDATE SET connection_id=excluded.connection_id,name=excluded.name,type=excluded.type,currency=excluded.currency,balance=excluded.balance,number_masked=excluded.number_masked,last_synced_at=excluded.last_synced_at,active=1`,
          )
          .bind(
            accountId,
            connection.id,
            connection.owner_id,
            account.id,
            account.name.slice(0, 160),
            account.type,
            account.currencyCode,
            cents(account.balance),
            masked,
            now,
            connection.id,
            lock,
          ),
      )
      if (account.type !== 'BANK' || account.currencyCode !== 'BRL') continue
      // A complete successful window also reconciles transactions removed by the bank.
      statements.push(
        db
          .prepare(
            `UPDATE entries SET bank_active=0 WHERE bank_account_id=? AND date BETWEEN ? AND ? AND ${fence}`,
          )
          .bind(accountId, from, to, connection.id, lock),
      )
      const seen = new Map<string, string>()
      for (const row of transactions) {
        if (!row) continue
        const signature = importBase(row)
        if (seen.has(row.key)) {
          if (seen.get(row.key) !== signature)
            throw new HttpError(
              502,
              'O banco retornou transações conflitantes. A atualização não foi aplicada.',
            )
          continue
        }
        seen.set(row.key, signature)
        const bankEntry = existing.find(
          (entry) => entry.bank_account_id === accountId && entry.bank_transaction_id === row.key,
        )
        const adopted = bankEntry ? undefined : available.get(importBase(row))?.shift()
        const previousEntry = bankEntry ?? adopted
        let identity = previousEntry?.import_identity ?? ''
        if (!previousEntry) {
          let occurrence = 1
          while (occupied.has(importIdentity(row, occurrence))) occurrence++
          identity = importIdentity(row, occurrence)
          occupied.add(identity)
          imported++
        } else updated++
        writes.push({
          id: previousEntry?.id ?? crypto.randomUUID(),
          owner_id: connection.owner_id,
          kind: row.kind,
          description: row.description,
          category:
            previousEntry?.category ??
            (row.kind === 'expense' && /pagamento.*fatura/i.test(row.description)
              ? 'Dívidas'
              : 'Sem categoria'),
          amount: row.amount,
          date: row.date,
          import_key: previousEntry?.import_key ?? `bank:${accountId}:${row.key}`,
          import_subject: `user:${connection.owner_id}`,
          import_identity: identity,
          bank_account_id: accountId,
          bank_transaction_id: row.key,
        })
      }
    }
    if (writes.length) {
      // One bound JSON array keeps 500 rows below D1's query/parameter limits.
      const columns = [
        'id',
        'owner_id',
        'kind',
        'description',
        'category',
        'amount',
        'date',
        'import_key',
        'import_subject',
        'import_identity',
        'bank_account_id',
        'bank_transaction_id',
      ]
      statements.push(
        db
          .prepare(
            `INSERT INTO entries(${columns.join(',')}) SELECT ${columns.map((column) => `json_extract(value,'$.${column}')`).join(',')} FROM json_each(?) WHERE ${fence} ON CONFLICT(id) DO UPDATE SET bank_account_id=excluded.bank_account_id,bank_transaction_id=excluded.bank_transaction_id,bank_active=1,kind=excluded.kind,description=excluded.description,amount=excluded.amount,date=excluded.date`,
          )
          .bind(JSON.stringify(writes), connection.id, lock),
      )
    }
    statements.push(
      db
        .prepare(
          'UPDATE bank_connections SET status=?,last_synced_at=? WHERE id=? AND lock_token=? AND disconnected_at IS NULL',
        )
        .bind(item.status, now, connection.id, lock),
    )
    const results = await db.batch(statements)
    if (!results.at(-1)?.meta.changes)
      throw new HttpError(409, 'A conexão mudou durante a atualização. Tente novamente.')
    return { imported, updated, status: item.status }
  } finally {
    await db
      .prepare(
        'UPDATE bank_connections SET lock_token=NULL,lock_until=0,last_attempt_at=? WHERE id=? AND lock_token=?',
      )
      .bind(new Date().toISOString(), connection.id, lock)
      .run()
  }
}
export async function pollConnections(env: Env, itemId?: string) {
  if (!configured(env)) return
  if (!itemId)
    await env.DB.prepare('DELETE FROM bank_webhook_events WHERE created_at<?')
      .bind(Date.now() - 7 * 24 * 60 * 60_000)
      .run()
  const rows = await env.DB.prepare(
    `SELECT * FROM bank_connections WHERE disconnected_at IS NULL ${itemId ? 'AND item_id=?' : 'ORDER BY COALESCE(last_attempt_at,created_at) LIMIT 1'}`,
  )
    .bind(...(itemId ? [itemId] : []))
    .all<Connection>()
  for (const connection of rows.results) {
    try {
      await syncConnection(env, connection)
    } catch (error) {
      if (error instanceof PluggyError && error.providerStatus === 404) {
        await env.DB.prepare(
          "UPDATE bank_connections SET status='OUTDATED' WHERE id=? AND disconnected_at IS NULL AND lock_until<?",
        )
          .bind(connection.id, Date.now())
          .run()
      }
      // Never log bank data, item ids, credentials, or upstream response bodies.
      console.error('Bank synchronization deferred', {
        status: error instanceof HttpError || error instanceof PluggyError ? error.status : 500,
      })
    }
  }
}
