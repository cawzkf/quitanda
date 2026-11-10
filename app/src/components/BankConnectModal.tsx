import { useEffect, useRef, useState, type ComponentProps, type ComponentType } from 'react'
import { Building2, ShieldCheck } from 'lucide-react'
import type { PluggyConnect } from 'react-pluggy-connect'
import { api } from '../lib/api'
import { productLabel, shortDate, type BankConnectToken, type BankingStatus } from '../lib/banking'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import './banking.css'

const MEU_PLUGGY_ID = 200
const MEU_PLUGGY_IN_USE =
  'O MeuPluggy não foi conectado. Ele já pode estar conectado em outro lugar, como outra conta da Quitanda ou outro ambiente. Desconecte lá e tente de novo.'

type Widget = ComponentType<ComponentProps<typeof PluggyConnect>>
type ConsentPreview = {
  institution: string
  products: string[]
  consentExpiresAt: string | null
  reconnect: boolean
}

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
  const [review, setReview] = useState<(ConsentPreview & { itemId: string }) | null>(null)
  const alive = useRef(true)
  const saving = useRef(false)
  /** Set once the widget hands over an authorized item; its own close event must not cancel the flow. */
  const handedOff = useRef(false)
  /** MeuPluggy consent sent but no item created yet: Pluggy rejects it when it is already linked elsewhere. */
  const meuPluggyPending = useRef(false)
  const selected = useRef<number | null>(null)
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

  const save = async (itemId: string, confirmed = false) => {
    if (saving.current) return
    saving.current = true
    handedOff.current = true
    setPendingItem(itemId)
    setWidget(null)
    setBusy(true)
    setError('')
    try {
      await api('/banking/connections', 'POST', { item_id: itemId, confirmed })
      if (alive.current) await onConnected()
    } catch (error) {
      if (alive.current) setError((error as Error).message)
    } finally {
      saving.current = false
      if (alive.current) setBusy(false)
    }
  }

  /** New connections stop for explicit confirmation; a reconnection renews an existing one. */
  const authorized = async (itemId: string) => {
    if (connectionId) return save(itemId)
    handedOff.current = true
    setWidget(null)
    setPendingItem(itemId)
    setBusy(true)
    setError('')
    try {
      const preview = await api<ConsentPreview>(`/banking/items/${itemId}`)
      if (!alive.current) return
      if (preview.reconnect) return save(itemId)
      setReview({ itemId, ...preview })
    } catch (error) {
      if (alive.current) setError((error as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  const refuse = async (itemId: string) => {
    setBusy(true)
    setError('')
    try {
      await api(`/banking/items/${itemId}/reject`, 'POST', {})
      if (alive.current) onClose()
    } catch (error) {
      if (alive.current) setError((error as Error).message)
    } finally {
      if (alive.current) setBusy(false)
    }
  }

  if (review)
    return (
      <Modal title="Confirmar compartilhamento" onClose={() => void refuse(review.itemId)}>
        <div className="bank-connect-intro">
          <span className="bank-connect-icon">
            <ShieldCheck size={26} aria-hidden="true" />
          </span>
          <p>
            O <strong>{review.institution}</strong> autorizou o compartilhamento. Confira antes de
            ativar: a Quitanda só passa a ler seus dados depois da sua confirmação.
          </p>
          <dl className="bank-review">
            <div>
              <dt>Dados que a Quitanda vai ler</dt>
              <dd>
                {review.products.length
                  ? review.products.map(productLabel).join(', ')
                  : 'Informados pelo banco'}
              </dd>
            </div>
            <div>
              <dt>Válido até</dt>
              <dd>{shortDate(review.consentExpiresAt) ?? 'Prazo definido no banco'}</dd>
            </div>
            <div>
              <dt>Finalidade</dt>
              <dd>Mostrar saldos, faturas e lançamentos na sua Minha banca. Somente leitura.</dd>
            </div>
          </dl>
          <p className="bank-detail-copy">
            Você pode revogar quando quiser em Ajustes. Se recusar agora, o consentimento é revogado
            no banco e nada é importado.
          </p>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <div className="form-actions">
            <Button isDisabled={busy} onPress={() => void refuse(review.itemId)}>
              Recusar e revogar
            </Button>
            <Button
              variant="primary"
              isDisabled={busy}
              onPress={() => {
                setReview(null)
                void save(review.itemId, true)
              }}
            >
              {busy ? 'Aguarde…' : 'Confirmar e ativar'}
            </Button>
          </div>
        </div>
      </Modal>
    )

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
        onEvent={(payload) => {
          if (payload.event === 'SELECTED_INSTITUTION')
            selected.current = payload.connector?.id ?? null
          if (payload.event === 'SUBMITTED_CONSENT')
            meuPluggyPending.current = selected.current === MEU_PLUGGY_ID
          if ('item' in payload) meuPluggyPending.current = false
        }}
        onSuccess={({ item }) => authorized(item.id)}
        onError={async ({ data }) => {
          if (data?.item?.id) {
            await authorized(data.item.id)
          } else if (alive.current) {
            setWidget(null)
            setError(
              meuPluggyPending.current
                ? MEU_PLUGGY_IN_USE
                : 'A conexão não foi concluída. Tente novamente ou escolha outro banco.',
            )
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
          if (saving.current || handedOff.current || !alive.current) return
          if (meuPluggyPending.current) {
            meuPluggyPending.current = false
            setWidget(null)
            setError(MEU_PLUGGY_IN_USE)
            return
          }
          onClose()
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
