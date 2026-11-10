import { useState } from 'react'
import { api } from '../lib/api'
import { useApp } from '../state/useApp'

/** Settings switch: show my personal banca in the shared one, except wishes with the eye closed. */
export function SharePersonal() {
  const { session, refreshSession, reload, notify } = useApp()
  const me = session!.members.find((member) => member.id === session!.user.id)
  const [busy, setBusy] = useState(false)
  const enabled = !!me?.share_personal
  return (
    <div className="settings-row">
      <div>
        <strong>Mostrar minha banca na Nossa banca</strong>
        <small>
          Lançamentos, contas, cartões, saldo do banco e desejos aparecem para quem participa.
          Desejos com o olho fechado ficam só com você.
        </small>
      </div>
      <button
        className={`prototype-switch ${enabled ? 'checked' : ''}`}
        role="switch"
        aria-label="Mostrar minha banca na Nossa banca"
        aria-checked={enabled}
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await api('/spaces/share', 'PATCH', { share: !enabled })
            await refreshSession()
            await reload()
            notify(
              enabled
                ? 'Sua banca deixou de aparecer na Nossa banca.'
                : 'Sua banca agora aparece na Nossa banca.',
            )
          } catch (error) {
            notify((error as Error).message)
          } finally {
            setBusy(false)
          }
        }}
      />
    </div>
  )
}
