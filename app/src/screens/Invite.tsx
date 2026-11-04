import { value } from '../lib/form'
import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Check, Copy, Link as LinkIcon, LockKeyhole, Users, X } from 'lucide-react'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { api } from '../lib/api'
import { AsyncForm, Field, FormError } from '../components/ui/Forms'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { VisaoGeral } from './visao-geral/VisaoGeral'

function PrivacyNotice() {
  return (
    <div className="invite-privacy">
      <strong>O que a pessoa vai ver</strong>
      <p>
        <Check size={15} /> Os lançamentos e planos feitos na Nossa banca
      </p>
      <p>
        <Check size={15} /> Pode participar do planejamento de vocês
      </p>
      <p>
        <X size={15} /> Nunca vê os dados da sua Minha banca
      </p>
    </div>
  )
}

export default function Invite() {
  const { session, refreshSession, notify, reload } = useApp()
  const { setBanca } = useBanca()
  const [params] = useSearchParams()
  const [invite, setInvite] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [pasteInvite, setPasteInvite] = useState(false)
  const navigate = useNavigate()
  const incoming = params.get('convite') ?? ''
  const accepting = !!incoming || pasteInvite
  const create = async () => {
    setBusy(true)
    setError('')
    try {
      const result = await api<{ token: string }>('/invites', 'POST', {})
      setInvite(`${window.location.origin}/#/convidar?convite=${result.token}`)
      setCopied(false)
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const acceptForm = (
    <AsyncForm
      submitLabel="Aceitar convite"
      onSubmit={async (form) => {
        const raw = value(form, 'token').trim()
        const inviteToken = raw.includes('convite=')
          ? new URLSearchParams(raw.split('?').at(-1)).get('convite')
          : raw
        if (!inviteToken || !/^[a-f0-9]{64}$/.test(inviteToken))
          throw new Error('Confira o link ou código do convite.')
        await api('/invites/accept', 'POST', { token: inviteToken })
        await refreshSession()
        setBanca('nossa')
        notify('Você entrou na Nossa banca.')
        navigate('/')
      }}
    >
      <Field label="Link ou código do convite">
        <span className="input-icon">
          <LinkIcon size={16} />
          <input name="token" required defaultValue={incoming} placeholder="Cole o convite aqui" />
        </span>
      </Field>
    </AsyncForm>
  )

  if (accepting)
    return (
      <section className="incoming-invite">
        <img src="/figma/logo.svg" width="56" height="56" alt="Quitanda" />
        <h1>Chamaram você para a Nossa banca</h1>
        <p>
          Um espaço para os planos de vocês. Cada pessoa mantém suas contas pessoais privadas, sem
          precisar de conta conjunta no banco.
        </p>
        <div className="incoming-invite-people">
          <span>{session!.user.name[0].toUpperCase()}</span>
          <span>
            <Users size={24} />
          </span>
        </div>
        <PrivacyNotice />
        {session!.space ? (
          <div className="incoming-invite-existing">
            <p>
              Você já faz parte de {session!.space.name}. Não é possível entrar em outra banca ao
              mesmo tempo.
            </p>
            <Button onPress={() => navigate('/')}>Ir para minha banca</Button>
          </div>
        ) : (
          acceptForm
        )}
        <small>
          <LockKeyhole size={13} /> O convite vale por 7 dias e só pode ser usado uma vez.
        </small>
        <button
          className="invite-back"
          onClick={() => {
            if (pasteInvite) setPasteInvite(false)
            else navigate('/')
          }}
        >
          Voltar
        </button>
      </section>
    )

  return (
    <>
      <div className="invite-overview" aria-hidden="true" inert>
        <VisaoGeral />
      </div>
      <Modal title="Convidar para a Nossa banca" onClose={() => navigate('/')}>
        <div className="invite-content">
          <p className="invite-intro">
            Compartilhem os planos, mesmo com contas separadas no banco. Envie um convite e a outra
            pessoa entra com o próprio login.
          </p>
          {session!.space ? (
            <>
              <details className="invite-members">
                <summary>
                  {session!.space.name} · {session!.members.length}{' '}
                  {session!.members.length === 1 ? 'pessoa' : 'pessoas'}
                </summary>
                <ul>
                  {session!.members.map((member) => (
                    <li key={member.id}>
                      <span className="avatar">{member.name[0].toUpperCase()}</span>
                      <span>
                        <strong>{member.name}</strong>
                        <small>{member.email}</small>
                      </span>
                      <small>{member.role === 'owner' ? 'Criou a banca' : 'Integrante'}</small>
                    </li>
                  ))}
                </ul>
              </details>
              <div className="invite-divider">compartilhe um link</div>
              {invite ? (
                <div className="invite-link">
                  <Field label="Link de convite">
                    <span className="input-icon">
                      <LinkIcon size={15} />
                      <input readOnly value={invite} onFocus={(event) => event.target.select()} />
                    </span>
                  </Field>
                  <Button
                    onPress={async () => {
                      try {
                        await navigator.clipboard.writeText(invite)
                        setCopied(true)
                        notify('Convite copiado.')
                      } catch {
                        setError('Não foi possível copiar. Selecione e copie o link acima.')
                      }
                    }}
                  >
                    {copied ? <Check size={15} /> : <Copy size={15} />}
                    {copied ? 'Copiado' : 'Copiar link'}
                  </Button>
                </div>
              ) : (
                <Button onPress={() => void create()} isDisabled={busy}>
                  <LinkIcon size={15} />
                  {busy ? 'Gerando…' : 'Gerar convite'}
                </Button>
              )}
              <small className="invite-validity">
                O link vale por 7 dias e só funciona uma vez. Envie para a pessoa que você quer
                convidar.
              </small>
              <PrivacyNotice />
              <FormError message={error} />
              <div className="invite-footer">
                <Button onPress={() => navigate('/')}>Cancelar</Button>
                {invite && (
                  <Button variant="primary" onPress={() => navigate('/')}>
                    Concluir
                  </Button>
                )}
              </div>
            </>
          ) : (
            <>
              <div className="invite-bancas">
                <span>
                  Sua banca<small>só você vê</small>
                </span>
                <b>+</b>
                <span>
                  Nossa banca<small>planos compartilhados</small>
                </span>
              </div>
              <PrivacyNotice />
              <AsyncForm
                submitLabel="Criar Nossa banca"
                onSubmit={async (form) => {
                  await api('/spaces', 'POST', { name: value(form, 'name') })
                  await refreshSession()
                  setBanca('nossa')
                  await reload()
                  notify('Nossa banca criada. Agora você pode convidar.')
                }}
              >
                <Field label="Nome da banca">
                  <input name="name" required maxLength={80} defaultValue="Nossa banca" />
                </Field>
              </AsyncForm>
              <button className="invite-paste" onClick={() => setPasteInvite(true)}>
                Recebeu um convite? Cole o link aqui <LinkIcon size={14} />
              </button>
            </>
          )}
        </div>
      </Modal>
    </>
  )
}
