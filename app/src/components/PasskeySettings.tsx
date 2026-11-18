import { useCallback, useEffect, useState } from 'react'
import { Fingerprint, Trash2 } from 'lucide-react'
import { api } from '../lib/api'
import {
  forgetPasskeyHere,
  localPasskeys,
  passkeyAddress,
  passkeyHere,
  passkeysSupported,
  registerPasskey,
  type Passkey,
} from '../lib/passkeys'
import { useApp } from '../state/useApp'

const day = (iso: string) =>
  new Date(iso).toLocaleDateString('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })

/** Settings rows to add this device's biometrics (a passkey) and remove old ones. */
export function PasskeySettings() {
  const { notify } = useApp()
  const [passkeys, setPasskeys] = useState<Passkey[] | null>(null)
  const [busy, setBusy] = useState(false)
  const [open, setOpen] = useState(false)
  const load = useCallback(() => {
    api<Passkey[]>('/passkeys')
      .then(setPasskeys)
      .catch(() => setPasskeys([]))
  }, [])
  useEffect(load, [load])
  const supported = passkeysSupported()
  const address = passkeyAddress()
  const mine = localPasskeys()
  const active =
    !!passkeys?.length && (passkeyHere() || passkeys.some((passkey) => mine.includes(passkey.id)))
  return (
    <>
      <div className="settings-row">
        <div>
          <strong>Biometria</strong>
          <small>
            {!supported
              ? 'Este navegador não oferece passkeys.'
              : passkeys?.length
                ? `Entrada com digital, rosto ou PIN do aparelho em ${passkeys.length} ${passkeys.length === 1 ? 'aparelho' : 'aparelhos'}.`
                : 'Entre com digital, rosto ou PIN do aparelho, sem digitar a senha.'}
          </small>
          {!!passkeys?.length && (
            <button
              className="settings-text-action passkey-toggle"
              aria-expanded={open}
              onClick={() => setOpen((value) => !value)}
            >
              {open ? 'Ocultar aparelhos' : 'Ver aparelhos'}
            </button>
          )}
        </div>
        {supported &&
          (active ? (
            <span className="settings-status">Ativa neste aparelho</span>
          ) : address ? (
            <a className="settings-text-action" href={address}>
              Abrir por localhost
            </a>
          ) : (
            <button
              className="settings-text-action"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  await registerPasskey()
                  notify('Biometria ativada neste aparelho.')
                  load()
                } catch (error) {
                  notify((error as Error).message)
                  load()
                } finally {
                  setBusy(false)
                }
              }}
            >
              <Fingerprint size={14} />{' '}
              {busy
                ? 'Aguardando…'
                : passkeys?.length
                  ? 'Adicionar nova chave'
                  : 'Ativar neste aparelho'}
            </button>
          ))}
      </div>
      {open &&
        passkeys?.map((passkey) => (
          <div className="settings-row passkey-row" key={passkey.id}>
            <div>
              <strong>
                {passkey.name}
                {mine.includes(passkey.id) ? ' (este aparelho)' : ''}
              </strong>
              <small>
                Ativada em {day(passkey.created_at)}
                {passkey.last_used_at ? ` · último uso em ${day(passkey.last_used_at)}` : ''}
              </small>
            </div>
            <button
              className="settings-text-action"
              aria-label={`Remover biometria de ${passkey.name}`}
              onClick={async () => {
                try {
                  await api(`/passkeys/${encodeURIComponent(passkey.id)}`, 'DELETE')
                  forgetPasskeyHere()
                  notify('Biometria removida deste aparelho.')
                  load()
                } catch (error) {
                  notify((error as Error).message)
                }
              }}
            >
              <Trash2 size={14} /> Remover
            </button>
          </div>
        ))}
    </>
  )
}
