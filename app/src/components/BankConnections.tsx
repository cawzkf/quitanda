import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Building2, MailWarning, RefreshCw, ShieldCheck } from 'lucide-react'
import { api } from '../lib/api'
import {
  bankIsSyncing,
  bankLastSync,
  bankNeedsAuthorization,
  bankStatusLabel,
  consentDaysLeft,
  productLabel,
  shortDate,
  type BankConnection,
  type BankingStatus,
} from '../lib/banking'
import { AuditLog } from './AuditLog'
import { useApp } from '../state/useApp'
import { BankConnectModal } from './BankConnectModal'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import './banking.css'

const isDemo = import.meta.env.VITE_QUITANDA_DEMO === '1'

/** Consent panel row: when it was granted, until when it is valid and which data it covers. */
function ConsentDetails({
  connection,
  sandbox,
}: {
  connection: BankConnection
  sandbox: boolean
}) {
  const granted = shortDate(connection.consent_granted_at ?? connection.created_at)
  const expires = shortDate(connection.consent_expires_at)
  const days = consentDaysLeft(connection.consent_expires_at)
  const expired = connection.status === 'EXPIRED' || (days !== null && days <= 0)
  return (
    <div
      className="bank-consent"
      data-state={expired ? 'expired' : days !== null && days <= 30 ? 'soon' : 'ok'}
    >
      <dl>
        <div>
          <dt>Autorizado em</dt>
          <dd>{granted ?? 'Não informado'}</dd>
        </div>
        <div>
          <dt>Válido até</dt>
          <dd>
            {expires ?? (sandbox ? 'Sem prazo (Sandbox)' : 'Sem prazo definido')}
            {days !== null && (
              <small>
                {expired ? ' · vencido' : days <= 30 ? ` · vence em ${days} dia(s)` : ''}
              </small>
            )}
          </dd>
        </div>
      </dl>
      {!!connection.products?.length && (
        <ul className="bank-scope" aria-label="Dados autorizados">
          {connection.products.map((product) => (
            <li key={product}>{productLabel(product)}</li>
          ))}
        </ul>
      )}
      {expired && (
        <p className="bank-detail-copy">
          O consentimento venceu e a Quitanda parou de consultar o banco. Reconecte para renovar ou
          desconecte, com a opção de apagar os dados desta conexão.
        </p>
      )}
    </div>
  )
}

function AccountList({ accounts }: { accounts: BankConnection['accounts'] }) {
  return (
    <ul className="bank-accounts">
      {accounts.map((account) => (
        <li key={account.id}>
          <span>
            {account.name}
            <small>
              {account.type === 'CREDIT' ? 'Cartão de crédito' : 'Conta bancária'}
              {account.number_masked ? ` · ${account.number_masked}` : ''}
            </small>
          </span>
          <small>{account.space_id ? 'Nossa banca' : 'Pessoal'}</small>
        </li>
      ))}
    </ul>
  )
}

/** A revoked connection whose imported data was kept: visible, but never shown as connected. */
function RetainedConnection({
  connection,
  onErase,
}: {
  connection: BankConnection
  onErase: () => void
}) {
  return (
    <article className="bank-connection">
      <div className="bank-connection-heading">
        <span className="bank-connection-logo">
          <Building2 size={20} aria-hidden="true" />
        </span>
        <div>
          <strong>{connection.connector_name || 'Banco'}</strong>
          <small>{bankLastSync(connection.last_synced_at)}</small>
        </div>
        <span className="settings-status bank-status-attention" role="status">
          Conexão encerrada
        </span>
      </div>
      <div className="bank-consent" data-state="soon">
        <dl>
          <div>
            <dt>Autorizado em</dt>
            <dd>
              {shortDate(connection.consent_granted_at ?? connection.created_at) ?? 'Não informado'}
            </dd>
          </div>
          <div>
            <dt>Encerrada em</dt>
            <dd>{shortDate(connection.disconnected_at) ?? 'Não informado'}</dd>
          </div>
        </dl>
        {!!connection.products?.length && (
          <ul className="bank-scope" aria-label="Dados que foram autorizados">
            {connection.products.map((product) => (
              <li key={product}>{productLabel(product)}</li>
            ))}
          </ul>
        )}
        <p className="bank-detail-copy">
          O consentimento foi revogado. Estes dados não são mais atualizados, e você pode apagá-los
          quando quiser.
        </p>
      </div>
      <AccountList accounts={connection.accounts} />
      <div className="bank-connection-actions">
        <Button variant="ghost" onPress={onErase}>
          Apagar estes dados
        </Button>
      </div>
    </article>
  )
}

export function BankConnections({ onImport }: { onImport: () => void }) {
  const { data, session, reload, notify } = useApp()
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<BankingStatus | null>(null)
  const [connections, setConnections] = useState<BankConnection[]>([])
  const [retained, setRetained] = useState<BankConnection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [connect, setConnect] = useState<string | true | null>(
    params.get('conectar') === '1' ? true : null,
  )
  const [remove, setRemove] = useState<BankConnection | null>(null)
  const [purge, setPurge] = useState(true)
  const [erase, setErase] = useState<BankConnection | null>(null)
  const [auditOpen, setAuditOpen] = useState(false)
  const [busy, setBusy] = useState<string | null>(null)
  const pollingSince = useRef(0)
  const alive = useRef(true)
  const load = useCallback(async (signal?: AbortSignal) => {
    const [nextStatus, nextConnections] = await Promise.all([
      api<BankingStatus>('/banking/status', 'GET', undefined, signal),
      api<{ connections: BankConnection[]; retained?: BankConnection[] }>(
        '/banking/connections',
        'GET',
        undefined,
        signal,
      ),
    ])
    if (!signal?.aborted && alive.current) {
      setStatus(nextStatus)
      setConnections(nextConnections.connections)
      setRetained(nextConnections.retained ?? [])
    }
    return nextConnections.connections
  }, [])

  useEffect(() => {
    alive.current = true
    const controller = new AbortController()
    load(controller.signal)
      .catch((error: Error) => {
        if (!controller.signal.aborted) setError(error.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false)
      })
    return () => {
      alive.current = false
      controller.abort()
    }
  }, [load])

  const pendingConnectionIds = connections
    .filter((connection) => bankIsSyncing(connection.status))
    .map((connection) => connection.id)
    .join(',')
  useEffect(() => {
    if (!pendingConnectionIds) {
      pollingSince.current = 0
      return
    }
    if (!pollingSince.current) pollingSince.current = Date.now()
    const controller = new AbortController()
    let active = false
    const timer = setInterval(async () => {
      if (
        active ||
        document.visibilityState !== 'visible' ||
        Date.now() - pollingSince.current > 90_000
      )
        return
      active = true
      try {
        await Promise.all(
          pendingConnectionIds
            .split(',')
            .map((id) => api(`/banking/connections/${id}/sync`, 'POST', {}, controller.signal)),
        )
        const next = await load(controller.signal)
        if (
          !controller.signal.aborted &&
          !next.some((connection) => bankIsSyncing(connection.status))
        )
          await reload()
      } catch (error) {
        if (!controller.signal.aborted) setError((error as Error).message)
      } finally {
        active = false
      }
    }, 20_000)
    return () => {
      controller.abort()
      clearInterval(timer)
    }
  }, [pendingConnectionIds, load, reload])

  const closeConnect = () => {
    setConnect(null)
    if (params.has('conectar')) {
      const next = new URLSearchParams(params)
      next.delete('conectar')
      setParams(next, { replace: true })
    }
  }

  const sync = async (connection: BankConnection) => {
    setBusy(connection.id)
    setError('')
    try {
      const result = await api<{ imported: number; updated: number; status: string }>(
        `/banking/connections/${connection.id}/sync`,
        'POST',
        {},
      )
      const next = await load()
      await reload()
      // Reset the polling window after the user's sync action finishes.
      // oxlint-disable-next-line react/purity
      const syncCompletedAt = Date.now()
      pollingSince.current = next.some((connection) => bankIsSyncing(connection.status))
        ? syncCompletedAt
        : 0
      notify(
        bankIsSyncing(result.status)
          ? 'O banco está preparando seus dados. Acompanhe o status aqui.'
          : result.status === 'UPDATED'
            ? 'Dados bancários sincronizados.'
            : bankStatusLabel(result.status),
      )
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(null)
    }
  }

  const manualCards = data!.cards.filter((card) => !card.bank_account_id)
  return (
    <section
      className="prototype-panel settings-connections bank-connections"
      aria-labelledby="bank-connections-title"
    >
      <header className="bank-section-heading">
        <h2 id="bank-connections-title">Contas conectadas</h2>
        {status?.sandbox && <span className="bank-sandbox">Sandbox</span>}
      </header>
      <p className="bank-detail-copy">
        Suas conexões bancárias ficam disponíveis somente na Minha banca.
      </p>
      {loading && (
        <p role="status" className="settings-no-connection">
          Carregando conexões…
        </p>
      )}
      {error && (
        <p role="alert" className="form-error">
          {error}
        </p>
      )}
      {!loading && !status && (
        <Button
          onPress={async () => {
            setLoading(true)
            setError('')
            try {
              await load()
            } catch (error) {
              setError((error as Error).message)
            } finally {
              setLoading(false)
            }
          }}
        >
          Tentar novamente
        </Button>
      )}
      {status && !status.configured && (
        <div className="bank-setup-message">
          <Building2 size={20} aria-hidden="true" />
          <div>
            <strong>Conexão bancária aguardando configuração</strong>
            <p>
              A integração com a Pluggy precisa ser ativada pela administração da Quitanda. Enquanto
              isso, importe um extrato ou cadastre seus dados manualmente.
            </p>
          </div>
        </div>
      )}
      {status?.configured && !isDemo && session && !session.user.email_verified && (
        <div className="bank-setup-message">
          <MailWarning size={20} aria-hidden="true" />
          <div>
            <strong>Confirme seu e-mail para conectar seu banco real</strong>
            <p>
              Enviamos um link para {session.user.email}. Até confirmar, só aparecem instituições de
              teste.
            </p>
            <button
              className="settings-text-action"
              onClick={async () => {
                try {
                  await api('/auth/resend-verification', 'POST', {})
                  notify(`Enviamos um link de confirmação para ${session.user.email}.`)
                } catch (error) {
                  notify((error as Error).message)
                }
              }}
            >
              Reenviar link
            </button>
          </div>
        </div>
      )}
      {!loading && status?.configured && !connections.length && (
        <p className="settings-no-connection">
          {retained.length
            ? 'Nenhuma conexão ativa. Os dados abaixo vieram de uma conexão encerrada.'
            : 'Nenhum banco conectado. Autorize seu banco para trazer saldos, dados dos cartões e lançamentos de contas.'}
        </p>
      )}
      {connections.map((connection) => (
        <article key={connection.id} className="bank-connection">
          <div className="bank-connection-heading">
            <span className="bank-connection-logo">
              <Building2 size={20} aria-hidden="true" />
            </span>
            <div>
              <strong>{connection.connector_name || 'Banco conectado'}</strong>
              <small>{bankLastSync(connection.last_synced_at)}</small>
            </div>
            <span
              className={`settings-status ${bankNeedsAuthorization(connection.status) ? 'bank-status-attention' : ''}`}
              role="status"
            >
              {bankStatusLabel(connection.status)}
            </span>
          </div>
          <ConsentDetails connection={connection} sandbox={!!status?.sandbox} />
          {!!connection.accounts.length && <AccountList accounts={connection.accounts} />}
          {bankNeedsAuthorization(connection.status) && (
            <p className="bank-detail-copy">
              Confira a autorização no app do banco ou reconecte para continuar.
            </p>
          )}
          {bankIsSyncing(connection.status) && (
            <p className="bank-detail-copy">
              O banco pode levar alguns minutos para preparar seus dados. Use Sincronizar para
              consultar novamente.
            </p>
          )}
          <div className="bank-connection-actions">
            <Button
              isDisabled={!!busy || !status?.configured}
              onPress={() => void sync(connection)}
            >
              <RefreshCw size={14} aria-hidden="true" />
              {busy === connection.id ? 'Sincronizando…' : 'Sincronizar'}
            </Button>
            <Button
              isDisabled={!!busy || !status?.configured}
              onPress={() => setConnect(connection.id)}
            >
              Reconectar
            </Button>
            <Button
              variant="ghost"
              isDisabled={!!busy}
              onPress={() => {
                setPurge(true)
                setRemove(connection)
              }}
            >
              Desconectar
            </Button>
          </div>
        </article>
      ))}
      {retained.map((connection) => (
        <RetainedConnection
          key={connection.id}
          connection={connection}
          onErase={() => setErase(connection)}
        />
      ))}
      {manualCards.map((card) => (
        <div className="settings-row" key={card.id}>
          <div>
            <strong>{card.name}</strong>
            <small>
              {card.space_id ? 'Nossa banca' : 'Pessoal'} · final{' '}
              {card.last_four || 'não informado'}
            </small>
          </div>
          <span className="settings-status">Cadastro manual</span>
        </div>
      ))}
      <div className="bank-footer-actions">
        <Button variant="primary" isDisabled={loading || !status} onPress={() => setConnect(true)}>
          <Building2 size={15} aria-hidden="true" />
          Conectar banco
        </Button>
        <Button variant="ghost" onPress={onImport}>
          Importar extrato
        </Button>
        <Button variant="ghost" onPress={() => setAuditOpen(true)}>
          <ShieldCheck size={15} aria-hidden="true" />
          Histórico de acessos
        </Button>
      </div>
      {auditOpen && <AuditLog onClose={() => setAuditOpen(false)} />}
      {connect &&
        status &&
        (status.configured ? (
          <BankConnectModal
            status={status}
            connectionId={typeof connect === 'string' ? connect : undefined}
            onClose={closeConnect}
            onConnected={async () => {
              await load()
              await reload()
              closeConnect()
              notify('Conexão salva. Acompanhe a sincronização em Ajustes.')
            }}
          />
        ) : (
          <Modal title="Conectar banco" onClose={closeConnect}>
            <div className="bank-connect-intro">
              <p>
                A conexão por Open Finance ainda precisa ser configurada pela administração da
                Quitanda.
              </p>
              <p className="bank-detail-copy">
                Quando a integração estiver ativa, você poderá escolher seu banco e autorizar o
                acesso pela Pluggy, sem compartilhar sua senha com a Quitanda.
              </p>
              <div className="form-actions">
                <Button onPress={closeConnect}>Entendi</Button>
                <Button
                  variant="primary"
                  onPress={() => {
                    closeConnect()
                    onImport()
                  }}
                >
                  Importar extrato
                </Button>
              </div>
            </div>
          </Modal>
        ))}
      {erase && (
        <Modal
          title={`Apagar dados de ${erase.connector_name}?`}
          onClose={() => {
            if (!busy) setErase(null)
          }}
        >
          <div className="bank-connect-intro">
            <p>
              Contas, cartão e lançamentos importados por esta conexão serão apagados. Registros
              manuais e contas a pagar continuam. Não dá para desfazer.
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button isDisabled={!!busy} onPress={() => setErase(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                isDisabled={!!busy}
                onPress={async () => {
                  setBusy(erase.id)
                  setError('')
                  try {
                    await api(`/banking/connections/${erase.id}/purge`, 'POST', {})
                    await load()
                    await reload()
                    setErase(null)
                    notify('Dados da conexão apagados.')
                  } catch (error) {
                    setError((error as Error).message)
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {busy ? 'Apagando…' : 'Apagar dados'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
      {remove && (
        <Modal
          title={`Desconectar ${remove.connector_name}?`}
          onClose={() => {
            if (!busy) setRemove(null)
          }}
        >
          <div className="bank-connect-intro">
            <p>
              O consentimento será revogado e a Quitanda deixará de receber atualizações desta
              conexão.
            </p>
            <label className="bank-purge-option">
              <input
                type="checkbox"
                checked={!purge}
                onChange={(event) => setPurge(!event.target.checked)}
              />
              <span>
                <strong>Manter os dados importados</strong>
                <small>
                  Autorizo a Quitanda a guardar contas, cartão e lançamentos desta conexão, sem
                  atualização, até eu pedir para apagar.
                </small>
              </span>
            </label>
            {purge && (
              <p className="bank-detail-copy">
                Contas, cartão e lançamentos importados serão apagados. Registros manuais e contas a
                pagar continuam. Não dá para desfazer.
              </p>
            )}
            <p className="bank-detail-copy">
              Você também pode conferir os consentimentos no app do seu banco.
            </p>
            {error && (
              <p role="alert" className="form-error">
                {error}
              </p>
            )}
            <div className="form-actions">
              <Button isDisabled={!!busy} onPress={() => setRemove(null)}>
                Cancelar
              </Button>
              <Button
                variant="danger"
                isDisabled={!!busy}
                onPress={async () => {
                  setBusy(remove.id)
                  setError('')
                  try {
                    await api(
                      `/banking/connections/${remove.id}${purge ? '' : '?keep=1'}`,
                      'DELETE',
                    )
                    await load()
                    await reload()
                    setRemove(null)
                    notify(
                      purge
                        ? 'Banco desconectado e dados da conexão apagados.'
                        : 'Banco desconectado. Dados mantidos por sua escolha.',
                    )
                  } catch (error) {
                    setError((error as Error).message)
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {busy ? 'Desconectando…' : purge ? 'Desconectar e apagar' : 'Desconectar e manter'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
