import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { CheckCircle2, CircleAlert } from 'lucide-react'
import { api } from '../lib/api'
import { value } from '../lib/form'
import { useApp } from '../state/useApp'
import { AsyncForm, Field } from '../components/ui/Forms'
import { Button } from '../components/ui/Button'
import { ThemeSwitch } from '../components/ThemeSwitch'

/** Landing page for links sent by e-mail: confirm the address or choose a new password. */
export function EmailAction() {
  const location = useLocation()
  const token = new URLSearchParams(location.search).get('token') ?? ''
  const reset = location.pathname === '/redefinir-senha'
  return (
    <main className="entry-page entry-account">
      <ThemeSwitch className="entry-theme" />
      <section className="entry-content">
        <img className="entry-logo" src="/figma/logo.svg" width="56" height="56" alt="Quitanda" />
        {reset ? <ResetPassword token={token} /> : <ConfirmEmail token={token} />}
      </section>
    </main>
  )
}

function ConfirmEmail({ token }: { token: string }) {
  const { session, refreshSession } = useApp()
  const navigate = useNavigate()
  const [state, setState] = useState<'working' | 'done' | 'failed'>('working')
  const [message, setMessage] = useState('')
  const started = useRef(false)
  useEffect(() => {
    if (started.current) return
    started.current = true
    api('/auth/verify-email', 'POST', { token })
      .then(async () => {
        setState('done')
        if (session) await refreshSession().catch(() => undefined)
      })
      .catch((error: Error) => {
        setState('failed')
        setMessage(error.message)
      })
  }, [token, session, refreshSession])
  return (
    <div className="entry-account-card email-action">
      {state === 'working' && <p role="status">Confirmando seu e-mail…</p>}
      {state === 'done' && (
        <>
          <CheckCircle2 size={36} className="text-ink-green" aria-hidden="true" />
          <h1>E-mail confirmado</h1>
          <p>Sua conta está protegida e a recuperação de acesso por e-mail está liberada.</p>
        </>
      )}
      {state === 'failed' && (
        <>
          <CircleAlert size={36} className="text-ink-danger" aria-hidden="true" />
          <h1>Não foi possível confirmar</h1>
          <p>{message}</p>
          <p className="muted">Entre na sua conta e peça um novo link em Ajustes.</p>
        </>
      )}
      {state !== 'working' && (
        <Button variant="primary" onPress={() => navigate('/', { replace: true })}>
          Ir para a Quitanda
        </Button>
      )}
    </div>
  )
}

function ResetPassword({ token }: { token: string }) {
  const navigate = useNavigate()
  const [done, setDone] = useState(false)
  if (done)
    return (
      <div className="entry-account-card email-action">
        <CheckCircle2 size={36} className="text-ink-green" aria-hidden="true" />
        <h1>Senha alterada</h1>
        <p>Por segurança, as sessões abertas foram encerradas. Entre com a nova senha.</p>
        <Button variant="primary" onPress={() => navigate('/', { replace: true })}>
          Entrar
        </Button>
      </div>
    )
  return (
    <div className="entry-account-card email-action">
      <h1>Criar nova senha</h1>
      <AsyncForm
        submitLabel="Salvar nova senha"
        onSubmit={async (form) => {
          const password = value(form, 'password')
          if (password !== value(form, 'confirm')) throw new Error('As senhas não são iguais.')
          await api('/auth/reset-password', 'POST', { token, password })
          setDone(true)
        }}
      >
        <Field label="Nova senha" hint="Pelo menos 12 caracteres. Uma frase também funciona.">
          <input
            type="password"
            name="password"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
        </Field>
        <Field label="Repita a nova senha">
          <input
            type="password"
            name="confirm"
            autoComplete="new-password"
            required
            minLength={12}
            maxLength={128}
          />
        </Field>
      </AsyncForm>
    </div>
  )
}
