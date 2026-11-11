import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { applyTheme, readTheme, saveTheme, type ThemePreference } from '../state/theme'
import { api } from '../lib/api'
import { value } from '../lib/form'
import { download } from '../lib/money'
import { AsyncForm, Field } from '../components/ui/Forms'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { ImportForm } from '../components/ImportForm'
import { BankConnections } from '../components/BankConnections'
import { PasskeySettings } from '../components/PasskeySettings'
import { PurgeOnExpiry } from '../components/PurgeOnExpiry'
import { SharePersonal } from '../components/SharePersonal'

export default function Settings() {
  const { session, data, refreshSession, logout, mutate, notify } = useApp()
  const { banca } = useBanca()
  const [theme, setTheme] = useState<ThemePreference>(readTheme)
  const [dialog, setDialog] = useState<'profile' | 'password' | 'import' | 'delete' | null>(null)
  const navigate = useNavigate()
  return (
    <>
      <PageHeader title="Ajustes" subtitle="Contas conectadas, Nossa banca e privacidade" />
      <div className="prototype-settings-grid">
        <div className="section-stack">
          <BankConnections onImport={() => setDialog('import')} />
          <section className="prototype-panel">
            <h2>Nossa banca</h2>
            {session!.space ? (
              <>
                {session!.members.map((member) => (
                  <div className="settings-row" key={member.id}>
                    <span className="avatar">{member.name[0].toUpperCase()}</span>
                    <div>
                      <strong>
                        {member.name}
                        {member.id === session!.user.id ? ' (você)' : ''}
                      </strong>
                      <small>{member.role === 'owner' ? 'Criou a banca' : 'Integrante'}</small>
                    </div>
                  </div>
                ))}
                <SharePersonal />
                <Button onPress={() => navigate('/convidar')}>Convidar</Button>
              </>
            ) : (
              <>
                <p className="settings-no-connection">
                  Compartilhe os planos, mantendo sua banca pessoal privada.
                </p>
                <Button onPress={() => navigate('/convidar')}>
                  Criar ou entrar na Nossa banca
                </Button>
              </>
            )}
          </section>
        </div>
        <div className="section-stack">
          <section className="prototype-panel">
            <h2>Privacidade e segurança</h2>
            <PasskeySettings />
            <PurgeOnExpiry />
            <div className="settings-row">
              <div>
                <strong>Conversa privada</strong>
                <small>Visível somente para seu login</small>
              </div>
              <span className="prototype-switch checked" aria-hidden="true" />
            </div>
            <div className="settings-row">
              <div>
                <strong>Senha de acesso</strong>
                <small>Proteja sua conta</small>
              </div>
              <button className="settings-text-action" onClick={() => setDialog('password')}>
                Alterar
              </button>
            </div>
            <div className="settings-row">
              <div>
                <strong>Seus dados</strong>
                <small>Exportar a banca selecionada</small>
              </div>
              <button
                className="settings-text-action"
                onClick={async () => {
                  try {
                    const result = await mutate('/export', 'GET')
                    download(
                      `quitanda-${banca}-${data!.today}.json`,
                      JSON.stringify(result, null, 2),
                      'application/json',
                    )
                    notify('Exportação preparada.')
                  } catch (error) {
                    notify((error as Error).message)
                  }
                }}
              >
                Exportar
              </button>
            </div>
            <div className="settings-row">
              <div>
                <strong>Política de privacidade e termos</strong>
                <small>Como seus dados são usados e protegidos</small>
              </div>
              <Link className="settings-text-action" to="/privacidade">
                Ler
              </Link>
            </div>
          </section>
          <section className="prototype-panel">
            <h2>Aparência</h2>
            <div className="settings-appearance" role="group" aria-label="Aparência">
              {(
                [
                  { key: 'claro', label: 'Claro' },
                  { key: 'escuro', label: 'Escuro' },
                  { key: 'sistema', label: 'Sistema' },
                ] as const
              ).map((item) => (
                <button
                  key={item.key}
                  aria-pressed={theme === item.key}
                  onClick={() => {
                    setTheme(item.key)
                    saveTheme(item.key)
                    applyTheme(item.key)
                  }}
                >
                  {item.label}
                </button>
              ))}
            </div>
          </section>
          <section className="prototype-panel settings-account">
            <h2>Sua conta</h2>
            <div className="settings-row">
              <div>
                <strong>{session!.user.name}</strong>
                <small>{session!.user.email}</small>
              </div>
              <button className="settings-text-action" onClick={() => setDialog('profile')}>
                Editar
              </button>
            </div>
            <div className="settings-row">
              <div>
                <strong>Sair da conta</strong>
                <small>Encerra a sessão neste aparelho.</small>
              </div>
              <button
                className="settings-text-action"
                onClick={async () => {
                  try {
                    await logout()
                    navigate('/')
                  } catch (error) {
                    notify((error as Error).message)
                  }
                }}
              >
                Sair
              </button>
            </div>
            {!session!.user.email_verified && (
              <div className="settings-row">
                <div>
                  <strong>E-mail ainda não confirmado</strong>
                  <small>Confirme para proteger a conta e poder recuperar o acesso.</small>
                </div>
                <button
                  className="settings-text-action"
                  onClick={async () => {
                    try {
                      await api('/auth/resend-verification', 'POST', {})
                      notify(`Enviamos um link de confirmação para ${session!.user.email}.`)
                    } catch (error) {
                      notify((error as Error).message)
                    }
                  }}
                >
                  Reenviar link
                </button>
              </div>
            )}
            <div className="settings-row settings-danger">
              <div>
                <strong>Excluir minha conta</strong>
                <small>
                  Apaga seus dados e revoga as conexões bancárias. Não dá para desfazer.
                </small>
              </div>
              <button className="settings-text-action" onClick={() => setDialog('delete')}>
                Excluir
              </button>
            </div>
          </section>
        </div>
      </div>
      {dialog === 'import' && <ImportForm onClose={() => setDialog(null)} />}
      {dialog === 'profile' && (
        <Modal title="Sua conta" onClose={() => setDialog(null)}>
          <AsyncForm
            submitLabel="Salvar nome"
            onCancel={() => setDialog(null)}
            onSubmit={async (form) => {
              await api('/profile', 'PATCH', { name: value(form, 'name') })
              await refreshSession()
              notify('Nome atualizado.')
              setDialog(null)
            }}
          >
            <Field label="Nome">
              <input
                name="name"
                defaultValue={session!.user.name}
                required
                minLength={2}
                maxLength={80}
              />
            </Field>
            <Field label="E-mail">
              <input type="email" value={session!.user.email} disabled />
            </Field>
          </AsyncForm>
        </Modal>
      )}
      {dialog === 'delete' && (
        <Modal title="Excluir minha conta?" onClose={() => setDialog(null)}>
          <AsyncForm
            submitLabel="Excluir conta e dados"
            onCancel={() => setDialog(null)}
            onSubmit={async (form) => {
              if (value(form, 'confirm').trim().toUpperCase() !== 'EXCLUIR')
                throw new Error('Digite EXCLUIR para confirmar.')
              await api('/account/delete', 'POST', { password: value(form, 'password') })
              window.location.assign('/')
            }}
          >
            <p>Isto apaga de forma definitiva:</p>
            <ul className="delete-account-list">
              <li>seus lançamentos, contas a pagar, cartões, desejos e configurações;</li>
              <li>as conexões bancárias, revogando o consentimento no banco;</li>
              <li>sua biometria cadastrada e as sessões abertas.</li>
            </ul>
            <p className="muted">
              Na Nossa banca, se houver outra pessoa, a banca passa para ela sem os seus registros.
              O histórico de acessos é mantido por exigência de auditoria, sem dados pessoais.
            </p>
            <Field label="Senha atual">
              <input
                type="password"
                name="password"
                autoComplete="current-password"
                required
                minLength={12}
                maxLength={128}
              />
            </Field>
            <Field label='Digite "EXCLUIR" para confirmar'>
              <input name="confirm" required autoComplete="off" />
            </Field>
          </AsyncForm>
        </Modal>
      )}
      {dialog === 'password' && (
        <Modal title="Alterar senha" onClose={() => setDialog(null)}>
          <AsyncForm
            submitLabel="Alterar senha"
            onCancel={() => setDialog(null)}
            onSubmit={async (form) => {
              await api('/password', 'POST', {
                currentPassword: value(form, 'currentPassword'),
                password: value(form, 'password'),
              })
              notify('Senha alterada. As outras sessões foram encerradas.')
              setDialog(null)
            }}
          >
            <Field label="Senha atual">
              <input
                type="password"
                name="currentPassword"
                autoComplete="current-password"
                required
                minLength={12}
                maxLength={128}
              />
            </Field>
            <Field label="Nova senha" hint="Pelo menos 12 caracteres.">
              <input
                type="password"
                name="password"
                autoComplete="new-password"
                required
                minLength={12}
                maxLength={128}
              />
            </Field>
          </AsyncForm>
        </Modal>
      )}
    </>
  )
}
