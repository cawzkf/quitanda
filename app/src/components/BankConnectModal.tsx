import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import type { PluggyConnect } from 'react-pluggy-connect'
import { api } from '../lib/api'
import type { BankConnectToken, BankingStatus } from '../lib/banking'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import './banking.css'

type Widget = ComponentType<ComponentProps<typeof PluggyConnect>>

export function BankConnectModal({
  status,
  connectionId,
  onClose,
  onConnected,
}: {
  status: BankingStatus
  connectionId?: string
  onClose: () => void
  onConnected: () => Promise<void>
}) {
  const [widget, setWidget] = useState<{ Component: Widget; token: BankConnectToken } | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pendingItem, setPendingItem] = useState<string | null>(null)
  const alive = useRef(true)
  const saving = useRef(false)
  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  const start = async () => {
    setBusy(true)
    setError('')
    try {
      const [token, sdk] = await Promise.all([
        api<BankConnectToken>(
          '/banking/connect-token',
          'POST',
          connectionId ? { connection_id: connectionId } : {},
        ),
        import('react-pluggy-connect'),
      ])
      if (!alive.current) return
      if (connectionId && !token.itemId)
        throw new Error('Não foi possível preparar a reconexão. Tente novamente.')
      setWidget({ Component: sdk.PluggyConnect, token })
    } catch (error) {
      if (alive.current) setError((error as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const save = async (itemId: string) => {
    if (saving.current) return
    saving.current = true
    setPendingItem(itemId)
    setWidget(null)
    setBusy(true)
    setError('')
    try {
      await api('/banking/connections', 'POST', { item_id: itemId })
      if (alive.current) await onConnected()
    } catch (error) {
      if (alive.current) setError((error as Error).message)
    } finally {
      saving.current = false
      if (alive.current) setBusy(false)
    }
  }

  if (widget) {
    const { Component, token } = widget
    return (
      <Component
        connectToken={token.accessToken}
        includeSandbox={token.sandbox}
        updateItem={token.itemId}
        connectorIds={token.connectorIds}
        language="pt"
        theme={document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'}
        onSuccess={({ item }) => save(item.id)}
        onError={async ({ data }) => {
          if (data?.item?.id) {
            await save(data.item.id)
          } else if (alive.current) {
            setWidget(null)
            setError('A conexão não foi concluída. Tente novamente ou escolha outro banco.')
          }
        }}
        onLoadError={() => {
          if (alive.current) {
            setWidget(null)
            setError(
              'Não foi possível abrir a conexão segura. Confira sua internet e tente novamente.',
            )
          }
        }}
        onClose={() => {
          if (!saving.current && alive.current) onClose()
        }}
      />
    )
  }

  return (
    <Modal title={connectionId ? 'Reconectar banco' : 'Conectar banco'} onClose={onClose}>
      <div className="bank-connect-intro">
        <span className="bank-connect-icon">
          <Building2 size={26} aria-hidden="true" />
        </span>
        {status.sandbox && <p className="bank-sandbox">Ambiente de testes · Sandbox</p>}
        <p>
          Conecte seu banco para trazer saldos, dados dos cartões e lançamentos de contas para sua
          banca pessoal.
        </p>
        <div className="bank-consent-note">
          <ShieldCheck size={21} aria-hidden="true" />
          <p>
            Você escolhe o banco e autoriza o compartilhamento na conexão segura da Pluggy. A
            Quitanda não recebe sua senha bancária e não faz pagamentos ou transferências.
          </p>
        </div>
        <p className="bank-detail-copy">
          Você pode desconectar em Ajustes. O histórico já importado será mantido. Esta conexão fica
          disponível somente na Minha banca.
        </p>
        <p className="bank-detail-copy">
          As contas conectadas entram na Minha banca. O saldo do banco substitui a base manual;
          revise registros antigos que possam representar as mesmas transações.
        </p>
        {error && (
          <p className="form-error" role="alert">
            {error}
          </p>
        )}
        <div role="status" aria-live="polite">
          {busy
            ? pendingItem
              ? 'Salvando conexão e sincronizando seus dados…'
              : 'Preparando conexão segura…'
            : ''}
        </div>
        <div className="form-actions">
          <Button onPress={onClose}>{busy ? 'Fechar' : 'Agora não'}</Button>
          <Button
            variant="primary"
            isDisabled={busy}
            onPress={() => void (pendingItem ? save(pendingItem) : start())}
          >
            {busy ? 'Aguarde…' : pendingItem ? 'Tentar salvar conexão' : 'Continuar com a Pluggy'}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
