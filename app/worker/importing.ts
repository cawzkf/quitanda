import {
  existingImportIdentities,
  importBase,
  importIdentity,
  type ExistingImport,
  type ImportTransaction,
} from '../shared/importIdentity'
import { digest } from './auth'
import { HttpError } from './errors'
import { type AuthorizedContext, id } from './http'
import { amount, category, date, text, type Body } from './validation'

/** Import an updated statement as a multiset: existing occurrences stay, new ones are added. */
export async function importEntries(context: AuthorizedContext, entries: unknown) {
  const { db, info, user } = context
  if (!Array.isArray(entries) || !entries.length || entries.length > 500)
    throw new HttpError(400, 'Envie de 1 a 500 lançamentos.')
  const counts = new Map<string, number>()
  const identities = new Set<string>()
  const rows = entries.map((item: unknown) => {
    if (!item || typeof item !== 'object' || Array.isArray(item))
      throw new HttpError(400, 'Lançamento inválido no arquivo.')
    const row = item as Body
    const kind = text(row, 'kind', 10)
    const sourceKind = row.sourceKind === undefined ? kind : text(row, 'sourceKind', 10)
    if (!['income', 'expense'].includes(kind) || !['income', 'expense'].includes(sourceKind))
      throw new HttpError(400, 'Tipo de lançamento inválido no arquivo.')
    const transaction = {
      kind: kind as ImportTransaction['kind'],
      sourceKind: sourceKind as ImportTransaction['kind'],
      description: text(row, 'description'),
      date: date(row, 'date'),
      amount: amount(row, 'amount', 1),
    }
    const base = importBase(transaction)
    const occurrence =
      row.occurrence === undefined ? (counts.get(base) ?? 0) + 1 : amount(row, 'occurrence', 1, 500)
    counts.set(base, occurrence)
    const identity = importIdentity(transaction, occurrence)
    if (identities.has(identity))
      throw new HttpError(400, 'O arquivo contém identificadores de lançamento repetidos.')
    identities.add(identity)
    return {
      ...transaction,
      identity,
      category: category(row),
      importKey: digest(JSON.stringify([info.subject, text(row, 'sourceKey', 100)])),
    }
  })
  const dates = rows.map((row) => row.date).sort()
  const existing = await db
    .prepare(
      `SELECT r.id,r.kind,r.description,r.amount,r.date,r.created_at,r.import_key,r.import_identity FROM entries r WHERE ${info.ownWhere} AND r.import_key IS NOT NULL AND r.date>=? AND r.date<=? ORDER BY r.created_at,r.id`,
    )
    .bind(info.value, dates[0], dates.at(-1))
    .all<ExistingImport>()
  const legacy = existingImportIdentities(existing.results).filter((row) => row.legacy)
  // Indexing old rows and inserting new ones is atomic, including concurrent re-exports.
  const statements = [
    ...legacy.map((row) =>
      db
        .prepare(
          'UPDATE entries SET import_subject=?,import_identity=? WHERE id=? AND import_identity IS NULL',
        )
        .bind(info.subject, row.identity, row.id),
    ),
    ...rows.map((row) =>
      db
        .prepare(
          'INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date,import_key,import_subject,import_identity) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT DO NOTHING',
        )
        .bind(
          id(),
          user.id,
          info.spaceId,
          row.kind,
          row.description,
          row.category,
          row.amount,
          row.date,
          row.importKey,
          info.subject,
          row.identity,
        ),
    ),
  ]
  const results = await db.batch(statements)
  return {
    imported: results.slice(legacy.length).reduce((sum, result) => sum + result.meta.changes, 0),
    total: rows.length,
  }
}
