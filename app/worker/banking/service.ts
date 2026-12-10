import {
  MEU_PLUGGY_ID,
  PluggyClient,
  PluggyError,
  type PluggyItem,
  type PluggyTransaction,
} from './pluggy.ts'
import type { Env } from '../http'
import { HttpError } from '../errors.ts'
import {
  existingImportIdentities,
  importBase,
  importIdentity,
} from '../../shared/importIdentity.ts'
import type { Entry } from '../../shared/types'
import { merchantKey } from '../../shared/merchant.ts'
import {
  audit,
  deniedError,
  errorDetail,
  itemConsentExpiry,
  itemProducts,
  type AuditAction,
} from './audit.ts'
import { creditPixSql } from './creditPix.ts'
import { laterInstallment } from '../../shared/finance.ts'
import { todayInManaus } from '../../shared/finance.ts'

export type Connection = {
  id: string
  owner_id: string
  item_id: string
  status: string
  disconnected_at: string | null
  connector_name?: string
}
let cached: { clientId: string; clientSecret: string; client: PluggyClient } | undefined
export const demo = (env: Env) => env.QUITANDA_DEMO === 'true'

/**
 * MeuPluggy reads the developer's own accounts, so an instance can restrict it to listed, confirmed
 * e-mails. Unset keeps it open (local development); the demonstration never offers it.
 */
export function meuPluggyAllowed(env: Env, email: string, verified = false) {
  if (demo(env)) return false
  const list = env.QUITANDA_MEUPLUGGY_USERS
  if (list === undefined) return true
  if (!verified) return false
  return list
    .split(',')
    .map((value) => value.trim().toLowerCase())
    .filter(Boolean)
    .includes(email.toLowerCase())
}
export const sandbox = (env: Env) => demo(env) || env.PLUGGY_SANDBOX !== 'false'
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
    if (!item.connector.isSandbox && (demo(env) || item.connector.id !== MEU_PLUGGY_ID))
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
const REFUND_PREFIX = /^(estorno|reembolso|devolu[cç][aã]o)(\s+(de|da|do))?[\s:-]*/i
const maskedNumber = (number?: string | null) =>
  number ? `•••• ${number.replace(/\D/g, '').slice(-4)}` : '••••'
const synced = (type: string, currency: string) =>
  (type === 'BANK' || type === 'CREDIT') && currency === 'BRL'

/**
 * On a card, bill payments are skipped (the checking account already records them as Dívidas) and
 * pending purchases are kept, flagged, so they count before the merchant confirms them.
 * Pluggy Sandbox labels every card purchase CREDIT, so there only refund descriptions are credits.
 */
export function normalizeTransaction(
  row: PluggyTransaction,
  from: string,
  to: string,
  card = false,
  sandbox = false,
) {
  const pending = card && row.status === 'PENDING'
  if ((row.status !== 'POSTED' && !pending) || row.currencyCode !== 'BRL') return null
  if (!['DEBIT', 'CREDIT'].includes(row.type))
    throw new HttpError(502, 'Tipo de transação bancária não suportado.')
  if (card && row.type === 'CREDIT' && /pagamento/i.test(row.description)) return null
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
    kind:
      row.type === 'DEBIT' || (card && sandbox && !/estorno|reembolso|devolu/i.test(row.description))
        ? ('expense' as const)
        : ('income' as const),
    description: row.description.trim().slice(0, 160),
    key: row.providerId ? `provider:${row.providerId}` : `id:${row.id}`,
    providerCategory: typeof row.category === 'string' ? row.category.slice(0, 80) : undefined,
    pending,
    ...installmentOf(row, card),
  }
}

/** Card installment ("3/10") and the bill month it is charged in, from the provider metadata. */
function installmentOf(row: PluggyTransaction, card: boolean) {
  const meta =
    card && row.creditCardMetadata && typeof row.creditCardMetadata === 'object'
      ? (row.creditCardMetadata as Record<string, unknown>)
      : {}
  const number = Number(meta.installmentNumber)
  const total = Number(meta.totalInstallments)
  if (!Number.isSafeInteger(number) || !Number.isSafeInteger(total) || total < 2 || total > 48)
    return {}
  const bill = String(meta.billForecastDate ?? '').slice(0, 7)
  return {
    installment: `${number}/${total}`,
    billMonth: /^\d{4}-\d{2}$/.test(bill) ? bill : undefined,
  }
}

/** The bill's due date, clamped to the month's last day. */
function billDate(month: string, dueDay: number) {
  const last = new Date(
    Date.UTC(Number(month.slice(0, 4)), Number(month.slice(5, 7)), 0),
  ).getUTCDate()
  return `${month}-${String(Math.min(dueDay, last)).padStart(2, '0')}`
}

const DAY = 86_400_000
/** A pending purchase already listed as posted (same merchant and amount, a few days apart). */
function postedTwin(
  row: { amount: number; description: string; date: string },
  posted: { amount: number; description: string; date: string }[],
) {
  const key = merchantKey(row.description)
  return posted.some(
    (other) =>
      other.amount === row.amount &&
      merchantKey(other.description) === key &&
      Math.abs(Date.parse(other.date) - Date.parse(row.date)) <= 5 * DAY,
  )
}

/**
 * Bill payments on the checking account, and bill installments or limit-to-cash repayments on the
 * card, repay old debt: counting them as spending would count the original purchases twice.
 */
function debtCategory(row: { kind: string; description: string }, card: boolean) {
  if (row.kind !== 'expense') return 'Sem categoria'
  const debt = card ? /parcelamento de fatura|limite convertido/i : /pagamento.*fatura/i
  return debt.test(row.description) ? 'Dívidas' : 'Sem categoria'
}

/** Provider categories mapped to app categories; transfers and investments stay uncategorized. */
const providerCategories: [RegExp, string][] = [
  [/credit card payment|interest|late payment|overdraft|loan/i, 'Dívidas'],
  [
    /taxi|\bride|transport|gas station|fuel|parking|\btolls?\b|car rental|vehicle|\bbus\b|subway/i,
    'Transporte',
  ],
  [/eating out|food delivery|restaurant|\bbars?\b|coffee|fast food/i, 'Restaurantes'],
  [/grocer|supermarket/i, 'Mercado'],
  [/education|school|universit|course|book/i, 'Educação'],
  [/pharmac|hospital|clinic|health|dentist|doctor|wellness|fitness|gym/i, 'Saúde'],
  [/streaming|digital service|subscription|software|music|video/i, 'Assinaturas'],
  [/\brent\b|housing|electricity|water|utilit|internet|telecom|phone|\bhome\b/i, 'Moradia'],
  [/beauty|salon|barber|aesthetic|cosmetic/i, 'Estética'],
  [/leisure|entertainment|travel|ticket|gaming|games|hotel|airline|flight|sports/i, 'Lazer'],
  [/shopping|clothing|electronics|services|tax on financial|\bpets?\b|gift/i, 'Outros'],
]

export function categoryFor(
  row: { kind: string; description: string; providerCategory?: string },
  card: boolean,
) {
  if (
    /investment/i.test(row.providerCategory ?? '') ||
    /\b(rdb|cdb|caixinha)\b/i.test(row.description)
  )
    return 'Investimentos'
  const debt = debtCategory(row, card)
  if (debt !== 'Sem categoria' || row.kind !== 'expense' || !row.providerCategory) return debt
  if (/transfer|income/i.test(row.providerCategory)) return 'Sem categoria'
  return (
    providerCategories.find(([pattern]) => pattern.test(row.providerCategory!))?.[1] ??
    'Sem categoria'
  )
}

export type CardBillItem = { description: string; amount: number; installment?: string }
export type CardBill = { month: string; amount: number; items: CardBillItem[] }

const nextMonth = (month: string, offset: number) => {
  const date = new Date(`${month}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}

/**
 * Open bill (purchases minus refunds of the latest forecast bill, pending included) followed by
 * the future bills already committed by the remaining installments of its purchases.
 */
export function billSchedule(rows: PluggyTransaction[]): CardBill[] | null {
  const meta = (row: PluggyTransaction) =>
    row.creditCardMetadata && typeof row.creditCardMetadata === 'object'
      ? (row.creditCardMetadata as Record<string, unknown>)
      : {}
  const forecast = (row: PluggyTransaction) => String(meta(row).billForecastDate ?? '').slice(0, 7)
  const valid = rows.filter(
    (row) =>
      ['POSTED', 'PENDING'].includes(row.status) &&
      row.currencyCode === 'BRL' &&
      /^\d{4}-\d{2}$/.test(forecast(row)),
  )
  if (!valid.length) return null
  const month = valid.map(forecast).sort().at(-1)!
  const bills = new Map<string, CardBillItem[]>([[month, []]])
  const add = (key: string, item: CardBillItem) => bills.set(key, [...(bills.get(key) ?? []), item])
  for (const row of valid) {
    if (forecast(row) !== month) continue
    const amount = Math.abs(cents(row.amount))
    const description = row.description
      .replace(/\s+\d{1,2}\/\d{1,2}$/, '')
      .trim()
      .slice(0, 80)
    if (row.type === 'CREDIT') {
      if (!/pagamento/i.test(row.description)) add(month, { description, amount: -amount })
      continue
    }
    if (row.type !== 'DEBIT') continue
    const number = Number(meta(row).installmentNumber)
    const total = Number(meta(row).totalInstallments)
    const installments =
      Number.isSafeInteger(number) && Number.isSafeInteger(total) && total > 1 && total <= 48
    add(month, {
      description,
      amount,
      ...(installments ? { installment: `${number}/${total}` } : {}),
    })
    if (!installments) continue
    for (let offset = 1; offset <= total - number; offset++)
      add(nextMonth(month, offset), {
        description,
        amount,
        installment: `${number + offset}/${total}`,
      })
  }
  return [...bills]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, items]) => ({
      month,
      amount: Math.max(
        0,
        items.reduce((sum, item) => sum + item.amount, 0),
      ),
      items: items.sort((a, b) => b.amount - a.amount),
    }))
}

/**
 * A personal bill, or a shared bill of a space the person belongs to, is paid when their checking
 * account shows a debit of the same amount up to 15 days around its due date. Personal bills match
 * first; each debit pays one bill and takes the bill's category over a generic one.
 */
export async function payBillsFromBank(db: D1Database, ownerId: string) {
  const bills = (
    await db
      .prepare(
        'SELECT id,amount,due_date,category FROM bills WHERE paid_entry_id IS NULL AND ((owner_id=? AND space_id IS NULL) OR space_id IN (SELECT space_id FROM members WHERE user_id=?)) ORDER BY space_id IS NOT NULL,due_date,id',
      )
      .bind(ownerId, ownerId)
      .all<{ id: string; amount: number; due_date: string; category: string }>()
  ).results
  if (!bills.length) return 0
  const debits = (
    await db
      .prepare(
        "SELECT e.id,e.amount,e.date,e.category FROM entries e WHERE e.owner_id=? AND e.space_id IS NULL AND e.kind='expense' AND e.bank_account_id IS NOT NULL AND e.card_id IS NULL AND e.bank_active=1 AND e.bank_pending=0 AND NOT EXISTS(SELECT 1 FROM bills b WHERE b.paid_entry_id=e.id) AND e.amount IN (SELECT value FROM json_each(?))",
      )
      .bind(ownerId, JSON.stringify([...new Set(bills.map((bill) => bill.amount))]))
      .all<{ id: string; amount: number; date: string; category: string }>()
  ).results
  const days = (a: string, b: string) => Math.abs(Date.parse(a) - Date.parse(b)) / 86_400_000
  const used = new Set<string>()
  const statements: D1PreparedStatement[] = []
  for (const bill of bills) {
    const debit = debits
      .filter((row) => row.amount === bill.amount && !used.has(row.id))
      .filter((row) => days(row.date, bill.due_date) <= 15)
      .sort((a, b) => days(a.date, bill.due_date) - days(b.date, bill.due_date))[0]
    if (!debit) continue
    used.add(debit.id)
    statements.push(
      db
        .prepare('UPDATE bills SET paid_entry_id=? WHERE id=? AND paid_entry_id IS NULL')
        .bind(debit.id, bill.id),
    )
    if (['Sem categoria', 'Outros'].includes(debit.category))
      statements.push(
        db.prepare('UPDATE entries SET category=? WHERE id=?').bind(bill.category, debit.id),
      )
  }
  if (statements.length) await db.batch(statements)
  return used.size
}

/**
 * Discards what a connection brought in: its accounts, the linked cards and every imported entry.
 * Manual records, bills and merchant category choices stay. Order respects the foreign keys.
 */
export async function purgeConnectionData(db: D1Database, connectionId: string, ownerId: string) {
  const accounts = `SELECT id FROM bank_accounts WHERE connection_id=? AND owner_id=?`
  const counted = await db
    .prepare(
      `SELECT (SELECT COUNT(*) FROM entries WHERE bank_account_id IN (${accounts})) AS entries,(SELECT COUNT(*) FROM bank_accounts WHERE connection_id=? AND owner_id=?) AS accounts`,
    )
    .bind(connectionId, ownerId, connectionId, ownerId)
    .first<{ entries: number; accounts: number }>()
  await db.batch([
    db
      .prepare(
        `DELETE FROM card_payments WHERE entry_id IN (SELECT id FROM entries WHERE bank_account_id IN (${accounts}))`,
      )
      .bind(connectionId, ownerId),
    db
      .prepare(`DELETE FROM entries WHERE bank_account_id IN (${accounts})`)
      .bind(connectionId, ownerId),
    db
      .prepare(`DELETE FROM cards WHERE bank_account_id IN (${accounts})`)
      .bind(connectionId, ownerId),
    db
      .prepare('DELETE FROM bank_accounts WHERE connection_id=? AND owner_id=?')
      .bind(connectionId, ownerId),
    db
      .prepare('UPDATE bank_connections SET data_purged_at=? WHERE id=? AND owner_id=?')
      .bind(new Date().toISOString(), connectionId, ownerId),
  ])
  return { entries: counted?.entries ?? 0, accounts: counted?.accounts ?? 0 }
}

type RetiredAccount = { name: string; type: string; currency: string; number_masked: string }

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
  let scope: string[] = []
  const trail = (action: AuditAction, result: 'ok' | 'error' | 'denied', detail: string) =>
    audit(db, {
      ownerId: connection.owner_id,
      connectionId: connection.id,
      institution: connection.connector_name,
      action,
      scope,
      result,
      detail,
    })
  try {
    const item = await client.getItem(connection.item_id)
    checkItem(item, connection.owner_id, env)
    scope = itemProducts(item)
    const expires = itemConsentExpiry(item)
    await db
      .prepare(
        'UPDATE bank_connections SET consent_granted_at=COALESCE(consent_granted_at,?),consent_expires_at=?,products=? WHERE id=? AND lock_token=?',
      )
      .bind(
        typeof item.createdAt === 'string' ? item.createdAt : null,
        expires,
        JSON.stringify(scope),
        connection.id,
        lock,
      )
      .run()
    if (expires && Date.parse(expires) <= Date.now()) {
      await db
        .prepare("UPDATE bank_connections SET status='EXPIRED' WHERE id=? AND lock_token=?")
        .bind(connection.id, lock)
        .run()
      await trail('expire', 'ok', 'Consentimento vencido; nenhum dado foi consultado.')
      const owner = await db
        .prepare(
          'SELECT u.purge_on_expiry,c.data_purged_at FROM users u JOIN bank_connections c ON c.owner_id=u.id WHERE c.id=?',
        )
        .bind(connection.id)
        .first<{ purge_on_expiry: number; data_purged_at: string | null }>()
      if (owner?.purge_on_expiry && !owner.data_purged_at) {
        const purged = await purgeConnectionData(db, connection.id, connection.owner_id)
        await trail(
          'purge',
          'ok',
          `Apagamento automático no vencimento: ${purged.accounts} conta(s) e ${purged.entries} lançamento(s).`,
        )
      }
      return { imported: 0, updated: 0, status: 'EXPIRED' }
    }
    if (item.status !== 'UPDATED' || item.executionStatus !== 'SUCCESS') {
      const status = item.status === 'UPDATED' ? 'ERROR' : item.status
      await db
        .prepare('UPDATE bank_connections SET status=? WHERE id=? AND lock_token=?')
        .bind(status, connection.id, lock)
        .run()
      await trail('sync', 'error', `Banco indisponível no momento (${status}).`)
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
      bills: CardBill[] | null
    }[] = []
    let count = 0
    // Sequential requests stay within the provider's request budget.
    for (const account of accounts) {
      const raw = synced(account.type, account.currencyCode)
        ? await client.getTransactions(account.id, from, to)
        : []
      const transactions = raw
        .map((row) =>
          normalizeTransaction(row, from, to, account.type === 'CREDIT', item.connector.isSandbox),
        )
        .filter((row) => row !== null)
      count += transactions.length
      if (count > 500)
        throw new HttpError(
          422,
          'Mais de 500 transações no período. A atualização não foi aplicada; importe o extrato por enquanto.',
        )
      fetched.push({
        account,
        transactions,
        bills: account.type === 'CREDIT' ? billSchedule(raw) : null,
      })
    }
    const existing = (
      await db
        .prepare(
          'SELECT * FROM entries WHERE owner_id=? AND space_id IS NULL ORDER BY created_at,id',
        )
        .bind(connection.owner_id)
        .all<Entry>()
    ).results
    const currentAccounts = accounts.length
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
    // A new consent gives the same account new provider ids: continue its history, never add a copy.
    const retired = (
      await db
        .prepare(
          'SELECT a.id,a.owner_id,a.connection_id,a.provider_account_id,a.name,a.type,a.currency,a.number_masked,c.disconnected_at FROM bank_accounts a JOIN bank_connections c ON c.id=a.connection_id WHERE a.owner_id=? AND c.id<>? AND c.disconnected_at IS NOT NULL ORDER BY c.disconnected_at DESC',
        )
        .bind(connection.owner_id, connection.id)
        .all<(typeof currentAccounts)[number] & RetiredAccount>()
    ).results.filter((row) => !currentAccounts.some((saved) => saved.id === row.id))
    const adopted = new Map<string, string>()
    const savedAccounts = [...currentAccounts]
    for (const account of accounts) {
      if (savedAccounts.some((saved) => saved.provider_account_id === account.id)) continue
      const masked = maskedNumber(account.number)
      const index = retired.findIndex(
        (row) =>
          row.type === account.type &&
          row.currency === account.currencyCode &&
          (/\d/.test(masked) ? row.number_masked === masked : row.name === account.name),
      )
      if (index < 0) continue
      const [row] = retired.splice(index, 1)
      adopted.set(account.id, row.id)
      savedAccounts.push({ ...row, provider_account_id: account.id })
    }
    const savedCards = savedAccounts.length
      ? (
          await db
            .prepare(
              `SELECT id,bank_account_id,due_day FROM cards WHERE bank_account_id IN (${savedAccounts.map(() => '?').join(',')})`,
            )
            .bind(...savedAccounts.map((saved) => saved.id))
            .all<{ id: string; bank_account_id: string; due_day: number }>()
        ).results
      : []
    if (new Set(accounts.map((account) => account.id)).size !== accounts.length)
      throw new HttpError(502, 'O banco retornou contas repetidas. A atualização não foi aplicada.')
    const merchants = new Map(
      (
        await db
          .prepare('SELECT merchant,category FROM merchant_categories WHERE owner_id=?')
          .bind(connection.owner_id)
          .all<{ merchant: string; category: string }>()
      ).results.map((row) => [row.merchant, row.category]),
    )
    const identities = existingImportIdentities(existing.filter((entry) => !entry.bank_pending))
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
    const writes: Record<string, string | number | null>[] = []
    for (const { account, transactions, bills } of fetched) {
      const saved = savedAccounts.find((saved) => saved.provider_account_id === account.id)
      if (saved && saved.owner_id !== connection.owner_id)
        throw new HttpError(409, 'Conta bancária já vinculada a outra conexão.')
      if (saved && saved.connection_id !== connection.id) {
        if (!saved.disconnected_at)
          throw new HttpError(409, 'Esta conta já está conectada. Atualize a conexão existente.')
      }
      const accountId = saved?.id ?? crypto.randomUUID()
      const masked = maskedNumber(account.number)
      if (adopted.has(account.id))
        statements.push(
          db
            .prepare(`UPDATE bank_accounts SET provider_account_id=? WHERE id=? AND ${fence}`)
            .bind(account.id, accountId, connection.id, lock),
        )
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
      if (!synced(account.type, account.currencyCode)) continue
      let cardId: string | null = null
      let newDueDay = 10
      if (account.type === 'CREDIT') {
        cardId =
          savedCards.find((card) => card.bank_account_id === accountId)?.id ?? crypto.randomUUID()
        const credit = account.creditData ?? {}
        const limit =
          typeof credit.creditLimit === 'number' && credit.creditLimit > 0
            ? cents(credit.creditLimit)
            : 0
        const debt = Math.max(0, cents(account.balance))
        const due =
          typeof credit.balanceDueDate === 'string' ? Number(credit.balanceDueDate.slice(8, 10)) : 0
        if (due >= 1 && due <= 31) newDueDay = due
        statements.push(
          db
            .prepare(
              `INSERT INTO cards(id,owner_id,name,last_four,credit_limit,debt,initial_debt,due_day,bank_account_id,bill_schedule) SELECT ?,?,?,?,?,?,?,?,?,? WHERE ${fence} ON CONFLICT(bank_account_id) DO UPDATE SET last_four=excluded.last_four,credit_limit=excluded.credit_limit,debt=excluded.debt,initial_debt=MAX(cards.initial_debt,excluded.debt),bill_schedule=excluded.bill_schedule`,
            )
            .bind(
              cardId,
              connection.owner_id,
              account.name.slice(0, 80),
              masked.replace(/\D/g, ''),
              limit,
              debt,
              debt,
              due >= 1 && due <= 31 ? due : 10,
              accountId,
              bills ? JSON.stringify(bills) : null,
              connection.id,
              lock,
            ),
        )
      }
      // A complete successful window also reconciles transactions removed by the bank.
      statements.push(
        db
          .prepare(
            `UPDATE entries SET bank_active=0 WHERE bank_account_id=? AND date>=? AND ${fence}`,
          )
          .bind(accountId, from, connection.id, lock),
      )
      statements.push(
        db
          .prepare(`DELETE FROM entries WHERE bank_account_id=? AND bank_pending=1 AND ${fence}`)
          .bind(accountId, connection.id, lock),
      )
      const dueDay =
        savedCards.find((card) => card.bank_account_id === accountId)?.due_day ?? newDueDay
      const rows = transactions
        .filter((row) => row !== null)
        .map((row) =>
          laterInstallment(row.installment) && row.billMonth
            ? { ...row, date: billDate(row.billMonth, dueDay) }
            : row,
        )
        .sort((a, b) => Number(a.pending) - Number(b.pending))
      const posted = [
        ...rows.filter((row) => !row.pending),
        ...existing.filter((entry) => entry.bank_account_id === accountId && !entry.bank_pending),
      ]
      const keys = new Set(rows.map((row) => row.key))
      const previousIds = new Map<string, Entry[]>()
      if (adopted.has(account.id))
        for (const entry of existing) {
          if (entry.bank_account_id !== accountId || entry.bank_pending) continue
          if (keys.has(entry.bank_transaction_id ?? '')) continue
          const base = importBase(entry)
          previousIds.set(base, [...(previousIds.get(base) ?? []), entry])
        }
      const refundCategory = (row: (typeof rows)[number]) => {
        if (!cardId || row.kind !== 'income') return undefined
        const key = merchantKey(row.description.replace(REFUND_PREFIX, ''))
        const saved = existing.find(
          (entry) =>
            entry.bank_account_id === accountId &&
            entry.kind === 'expense' &&
            entry.category !== 'Sem categoria' &&
            merchantKey(entry.description) === key,
        )
        if (saved) return saved.category
        if (merchants.has(key)) return merchants.get(key)
        const purchase = rows.find(
          (other) => other.kind === 'expense' && merchantKey(other.description) === key,
        )
        return purchase ? categoryFor(purchase, true) : undefined
      }
      const seen = new Map<string, string>()
      for (const row of rows) {
        const signature = importBase(row)
        if (seen.has(row.key)) {
          if (row.pending) continue
          if (seen.get(row.key) !== signature)
            throw new HttpError(
              502,
              'O banco retornou transações conflitantes. A atualização não foi aplicada.',
            )
          continue
        }
        const bankEntry =
          existing.find(
            (entry) => entry.bank_account_id === accountId && entry.bank_transaction_id === row.key,
          ) ?? (row.pending ? undefined : previousIds.get(signature)?.shift())
        if (row.pending && ((bankEntry && !bankEntry.bank_pending) || postedTwin(row, posted)))
          continue
        seen.set(row.key, signature)
        const adopted =
          bankEntry || row.pending ? undefined : available.get(importBase(row))?.shift()
        const previousEntry = bankEntry ?? adopted
        const fresh = !previousEntry || !!previousEntry.bank_pending
        let identity: string | null = previousEntry?.import_identity ?? null
        if (row.pending) identity = null
        else if (fresh) {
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
            previousEntry && previousEntry.category !== 'Sem categoria'
              ? previousEntry.category
              : (refundCategory(row) ??
                merchants.get(merchantKey(row.description)) ??
                categoryFor(row, cardId !== null)),
          amount: row.amount,
          date: row.date,
          import_key: row.pending
            ? `pending:${accountId}:${row.key}`
            : fresh
              ? `bank:${accountId}:${row.key}`
              : (previousEntry?.import_key ?? `bank:${accountId}:${row.key}`),
          import_subject: row.pending ? null : `user:${connection.owner_id}`,
          import_identity: identity,
          bank_account_id: accountId,
          bank_transaction_id: row.key,
          card_id: cardId ?? '',
          bank_pending: row.pending ? 1 : 0,
          installment: row.installment ?? null,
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
        'card_id',
        'bank_pending',
        'installment',
      ]
      statements.push(
        db
          .prepare(
            `INSERT INTO entries(${columns.join(',')}) SELECT ${columns.map((column) => (column === 'card_id' ? `NULLIF(json_extract(value,'$.card_id'),'')` : `json_extract(value,'$.${column}')`)).join(',')} FROM json_each(?) WHERE ${fence} ON CONFLICT(id) DO UPDATE SET bank_account_id=excluded.bank_account_id,bank_transaction_id=excluded.bank_transaction_id,bank_active=1,kind=excluded.kind,category=excluded.category,description=excluded.description,amount=excluded.amount,date=excluded.date,card_id=COALESCE(excluded.card_id,entries.card_id),bank_pending=excluded.bank_pending,installment=excluded.installment`,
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
    await db.prepare(creditPixSql('owner_id=?')).bind(connection.owner_id).run()
    const paidBills = await payBillsFromBank(db, connection.owner_id)
    await trail(
      'sync',
      'ok',
      `${accounts.length} conta(s); ${imported} lançamento(s) novo(s), ${updated} atualizado(s).`,
    )
    return { imported, updated, paidBills, status: item.status }
  } catch (error) {
    await trail(
      deniedError(error) ? 'denied' : 'sync',
      deniedError(error) ? 'denied' : 'error',
      errorDetail(error),
    ).catch(() => undefined)
    throw error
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
