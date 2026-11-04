import { useCallback, useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router'
import { Building2, RefreshCw } from 'lucide-react'
import { api } from '../lib/api'
import {
  bankIsSyncing,
  bankLastSync,
  bankNeedsAuthorization,
  bankStatusLabel,
  type BankConnection,
  type BankingStatus,
} from '../lib/banking'
import { useApp } from '../state/useApp'
import { BankConnectModal } from './BankConnectModal'
import { Button } from './ui/Button'
import { Modal } from './ui/Modal'
import './banking.css'

export function BankConnections({ onImport }: { onImport: () => void }) {
  const { data, reload, notify } = useApp()
  const [params, setParams] = useSearchParams()
  const [status, setStatus] = useState<BankingStatus | null>(null)
  const [connections, setConnections] = useState<BankConnection[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [connect, setConnect] = useState<string | true | null>(
    params.get('conectar') === '1' ? true : null,
  )
  const [remove, setRemove] = useState<BankConnection | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const pollingSince = useRef(0)
  const alive = useRef(true)
  const load = useCallback(async (signal?: AbortSignal) => {
    const [nextStatus, nextConnections] = await Promise.all([
      api<BankingStatus>('/banking/status', 'GET', undefined, signal),
      api<{ connections: BankConnection[] }>('/banking/connections', 'GET', undefined, signal),
    ])
    if (!signal?.aborted && alive.current) {
      setStatus(nextStatus)
      setConnections(nextConnections.connections)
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

  const manualCards = data!.cards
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
      {!loading && status?.configured && !connections.length && (
        <p className="settings-no-connection">
          Nenhum banco conectado. Autorize seu banco para trazer saldos, dados dos cartões e
          lançamentos de contas.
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
          {!!connection.accounts.length && (
            <ul className="bank-accounts">
              {connection.accounts.map((account) => (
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
          )}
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
            <Button variant="ghost" isDisabled={!!busy} onPress={() => setRemove(connection)}>
              Desconectar
            </Button>
          </div>
        </article>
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
      </div>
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
      {remove && (
        <Modal
          title={`Desconectar ${remove.connector_name}?`}
          onClose={() => {
            if (!busy) setRemove(null)
          }}
        >
          <div className="bank-connect-intro">
            <p>
              A Quitanda deixará de receber atualizações desta conexão. Os dados e lançamentos já
              importados serão mantidos no histórico.
            </p>
            <p className="bank-detail-copy">
              O último saldo importado será mantido e deixará de atualizar. Revise a base do saldo
              em Ajustes para continuar com registros manuais.
            </p>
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
                    await api(`/banking/connections/${remove.id}`, 'DELETE')
                    await load()
                    await reload()
                    setRemove(null)
                    notify('Banco desconectado. Histórico preservado.')
                  } catch (error) {
                    setError((error as Error).message)
                  } finally {
                    setBusy(null)
                  }
                }}
              >
                {busy ? 'Desconectando…' : 'Desconectar banco'}
              </Button>
            </div>
          </div>
        </Modal>
      )}
    </section>
  )
}
