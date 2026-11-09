import { HttpError } from '../errors'
import type { PluggyItem } from './pluggy'

export type AuditAction = 'connect' | 'sync' | 'revoke' | 'expire' | 'purge' | 'denied'

/** Products the person authorized, as reported by the provider (e.g. ACCOUNTS, CREDIT_CARDS). */
export function itemProducts(item: PluggyItem) {
  return Array.isArray(item.products)
    ? item.products.filter((value): value is string => typeof value === 'string').slice(0, 20)
    : []
}

export function itemConsentExpiry(item: PluggyItem) {
  const value = item.consentExpiresAt
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) ? value : null
}

/**
 * Appends one access record. Details never carry amounts, descriptions or account numbers; the
 * table rejects updates and deletes at the database level.
 */
export function auditStatement(
  db: D1Database,
  event: {
    ownerId: string
    connectionId?: string | null
    institution?: string
    action: AuditAction
    scope?: string[]
    result: 'ok' | 'error' | 'denied'
    detail?: string
  },
) {
  return db
    .prepare(
      'INSERT INTO audit_events(id,owner_id,connection_id,institution,action,scope,result,detail) VALUES (?,?,?,?,?,?,?,?)',
    )
    .bind(
      crypto.randomUUID(),
      event.ownerId,
      event.connectionId ?? null,
      (event.institution ?? '').slice(0, 160),
      event.action,
      JSON.stringify(event.scope ?? []),
      event.result,
      (event.detail ?? '').slice(0, 300),
    )
}

export async function audit(db: D1Database, event: Parameters<typeof auditStatement>[1]) {
  await auditStatement(db, event).run()
}

/** Ownership and authorization refusals are recorded as denied attempts. */
export const deniedError = (error: unknown) =>
  error instanceof HttpError && (error.status === 401 || error.status === 403)

export const errorDetail = (error: unknown) =>
  error instanceof HttpError ? error.message : 'Falha ao consultar o provedor.'
