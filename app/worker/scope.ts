import type { Session, Scope } from '../shared/types'
import { HttpError } from './errors'
export function scopeOf(value: unknown): Scope {
  if (value !== 'minha' && value !== 'nossa')
    throw new HttpError(400, 'Selecione uma banca válida.')
  return value
}
export function scopeInfo(session: Session, scope: Scope, requireSpace = false) {
  if (scope === 'nossa') {
    if (!session.space && requireSpace)
      throw new HttpError(409, 'Crie ou entre em uma banca compartilhada primeiro.')
    return {
      /** Shared records plus the personal records of members who chose to show their banca, minus hidden ones. */
      where:
        'EXISTS(SELECT 1 FROM members m WHERE m.space_id=? AND (r.space_id=m.space_id OR (r.space_id IS NULL AND r.hidden=0 AND m.share_personal=1 AND m.user_id=r.owner_id)))',
      ownWhere: 'r.space_id=?',
      value: session.space?.id ?? '',
      spaceId: session.space?.id ?? null,
      subject: `space:${session.space?.id ?? 'none'}`,
    }
  }
  return {
    where: 'r.owner_id=? AND r.space_id IS NULL',
    ownWhere: 'r.owner_id=? AND r.space_id IS NULL',
    value: session.user.id,
    spaceId: null,
    subject: `user:${session.user.id}`,
  }
}
export type ScopeInfo = ReturnType<typeof scopeInfo>
