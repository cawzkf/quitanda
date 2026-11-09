import { useEffect, useState } from 'react'
import { api } from '../lib/api'
import { useApp } from '../state/useApp'

/** Settings switch: discard a connection's imported data when its consent expires. */
export function PurgeOnExpiry() {
  const { notify } = useApp()
  const [enabled, setEnabled] = useState<boolean | null>(null)
  useEffect(() => {
    const controller = new AbortController()
    api<{ purge_on_expiry: boolean }>('/privacy', 'GET', undefined, controller.signal)
      .then((result) => setEnabled(result.purge_on_expiry))
      .catch(() => undefined)
    return () => controller.abort()
  }, [])
  return (
    <div className="settings-row">
      <div>
        <strong>Apagar dados quando o consentimento vencer</strong>
        <small>
          Ao vencer a autorização de um banco, os lançamentos que vieram dele são apagados
          automaticamente.
        </small>
      </div>
      <button
        className={`prototype-switch ${enabled ? 'checked' : ''}`}
        role="switch"
        aria-label="Apagar dados quando o consentimento vencer"
        aria-checked={!!enabled}
        disabled={enabled === null}
        onClick={async () => {
          const next = !enabled
          setEnabled(next)
          try {
            await api('/privacy', 'PATCH', { purge_on_expiry: next })
            notify(
              next
                ? 'Os dados de um banco serão apagados quando o consentimento vencer.'
                : 'Os dados serão mantidos no histórico quando o consentimento vencer.',
            )
          } catch (error) {
            setEnabled(!next)
            notify((error as Error).message)
          }
        }}
      />
    </div>
  )
}
