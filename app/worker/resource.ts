import { HttpError } from './errors'
export async function owned(
  db: D1Database,
  table: 'entries' | 'bills' | 'cards' | 'wishes',
  resourceId: string,
  userId: string,
) {
  const resource = await db
    .prepare(`SELECT * FROM ${table} WHERE id=? AND owner_id=?`)
    .bind(resourceId, userId)
    .first<Record<string, unknown>>()
  if (!resource) throw new HttpError(404, 'Item não encontrado ou sem permissão para alterar.')
  return resource
}
