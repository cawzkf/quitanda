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
      where: 'r.space_id=?',
      value: session.space?.id ?? '',
      spaceId: session.space?.id ?? null,
      subject: `space:${session.space?.id ?? 'none'}`,
    }
  }
  return {
    where: 'r.owner_id=? AND r.space_id IS NULL',
    value: session.user.id,
    spaceId: null,
    subject: `user:${session.user.id}`,
  }
}
export type ScopeInfo = ReturnType<typeof scopeInfo>
