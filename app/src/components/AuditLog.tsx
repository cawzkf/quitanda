import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { auditActionLabel, productLabel, type AuditEvent } from '../lib/banking'
import { Modal } from './ui/Modal'

const when = (value: string) =>
  new Date(value).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })

/** Read-only list of every access to the person's bank data, newest first. */
export function AuditLog({ onClose }: { onClose: () => void }) {
  const [events, setEvents] = useState<AuditEvent[] | null>(null)
  const [error, setError] = useState('')
  useEffect(() => {
    const controller = new AbortController()
    api<{ events: AuditEvent[] }>('/banking/audit', 'GET', undefined, controller.signal)
      .then((result) => setEvents(result.events))
      .catch((reason: Error) => {
        if (!controller.signal.aborted) setError(reason.message)
      })
    return () => controller.abort()
  }, [])
  return (
    <Modal title="Histórico de acessos" onClose={onClose} wide>
      <p className="bank-detail-copy">
        Cada consulta, autorização, revogação ou tentativa negada fica registrada aqui. O registro
        não pode ser alterado nem apagado, e não guarda valores nem descrições de lançamentos.
      </p>
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!events && !error && <p role="status">Carregando…</p>}
      {events && !events.length && <p className="muted">Nenhum acesso registrado ainda.</p>}
      {!!events?.length && (
        <ol className="audit-list">
          {events.map((event) => (
            <li key={event.id} data-result={event.result}>
              <div>
                <strong>{auditActionLabel[event.action]}</strong>
                <time dateTime={event.created_at}>{when(event.created_at)}</time>
              </div>
              <small>
                {[event.institution, event.detail].filter(Boolean).join(' · ')}
                {event.scope.length ? ` · Escopo: ${event.scope.map(productLabel).join(', ')}` : ''}
              </small>
            </li>
          ))}
        </ol>
      )}
    </Modal>
  )
}
