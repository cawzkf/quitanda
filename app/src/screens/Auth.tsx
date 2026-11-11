import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import {
  ArrowLeft,
  ArrowRight,
  Building2,
  Eye,
  EyeOff,
  FileDown,
  Fingerprint,
  LockKeyhole,
  ShieldCheck,
} from 'lucide-react'
import { value } from '../lib/form'
import { useApp } from '../state/useApp'
import { AsyncForm, Field } from '../components/ui/Forms'
import { Button } from '../components/ui/Button'
import { passkeyAddress, passkeysSupported, signInWithPasskey } from '../lib/passkeys'
import { ThemeSwitch } from '../components/ThemeSwitch'
import { DemoBanner } from '../components/DemoBanner'
import { api } from '../lib/api'

function ForgotPassword() {
  const [open, setOpen] = useState(false)
  const [sent, setSent] = useState(false)
  if (!open)
    return (
      <button type="button" className="entry-forgot" onClick={() => setOpen(true)}>
        Esqueci minha senha
      </button>
    )
  if (sent)
    return (
      <p role="status" className="entry-forgot-sent">
        Se houver uma conta com esse e-mail, enviamos um link para criar uma nova senha. Ele vale
        por 30 minutos. Confira também a caixa de spam.
      </p>
    )
  return (
    <div className="entry-forgot-form">
      <AsyncForm
        submitLabel="Enviar link"
        onCancel={() => setOpen(false)}
        onSubmit={async (form) => {
          await api('/auth/forgot-password', 'POST', { email: value(form, 'forgot_email') })
          setSent(true)
        }}
      >
        <Field label="E-mail da sua conta">
          <input
            name="forgot_email"
            type="email"
            autoComplete="email"
            required
            maxLength={254}
            placeholder="voce@exemplo.com"
          />
        </Field>
      </AsyncForm>
    </div>
  )
}

function PasskeySignIn({ onDone }: { onDone: () => Promise<void> }) {
  const [busy, setBusy] = useState(false)
  const [problem, setProblem] = useState('')
  const address = passkeyAddress()
  return (
    <div className="passkey-signin">
      <span className="passkey-divider">ou</span>
      {address ? (
        <p className="muted text-sm">
          Para entrar com biometria, abra a Quitanda por <a href={address}>localhost</a>.
        </p>
      ) : (
        <Button
          className="w-full"
          isDisabled={busy}
          onPress={async () => {
            setBusy(true)
            setProblem('')
            try {
              await signInWithPasskey()
              await onDone()
            } catch (error) {
              setProblem((error as Error).message)
            } finally {
              setBusy(false)
            }
          }}
        >
          <Fingerprint size={17} />
          {busy ? 'Aguardando confirmação…' : 'Entrar com biometria'}
        </Button>
      )}
      {problem && (
        <p role="alert" className="form-error">
          {problem}
        </p>
      )}
    </div>
  )
}

export function Auth() {
  const { login, error, refreshSession } = useApp()
  const navigate = useNavigate()
  const [screen, setScreen] = useState<'start' | 'login' | 'register'>('start')
  const [method, setMethod] = useState<'bank' | 'import'>('bank')
  const [bankAfterLogin, setBankAfterLogin] = useState(false)
  const [importAfterLogin, setImportAfterLogin] = useState(false)
  const [showPassword, setShowPassword] = useState(false)
  const invitation = new URLSearchParams(window.location.hash.split('?')[1]).get('convite')
  const register = screen === 'register'
  const openAccount = (mode: 'login' | 'register', importing = false, connecting = false) => {
    setImportAfterLogin(importing)
    setBankAfterLogin(connecting)
    setShowPassword(false)
    setScreen(mode)
  }
  return (
    <main className={`entry-page ${screen === 'start' ? 'entry-start' : 'entry-account'}`}>
      <ThemeSwitch className="entry-theme" />
      <DemoBanner />
      <section className="entry-content" aria-labelledby="entry-title">
        <img className="entry-logo" src="/figma/logo.svg" width="56" height="56" alt="Quitanda" />
        <div className="entry-progress" aria-label={`Passo ${screen === 'start' ? '1' : '2'} de 2`}>
          <span className={screen === 'start' ? 'active' : 'complete'} />
          <span className={screen !== 'start' ? 'active' : ''} />
          <small>Passo {screen === 'start' ? '1' : '2'} de 2</small>
        </div>
        {screen === 'start' ? (
          <>
            <header className="entry-heading">
              <h1 id="entry-title">
                {invitation ? 'Chamaram você para a Nossa banca' : 'Comece pelo seu banco'}
              </h1>
              <p>
                {invitation
                  ? 'Entre ou crie sua conta para aceitar o convite. Cada pessoa tem seu próprio login e escolhe o que compartilhar.'
                  : 'Traga seu extrato e organize seus cartões e faturas. Para proteger seus dados, cada pessoa tem seu próprio login.'}
              </p>
            </header>
            <div className="entry-options" role="group" aria-label="Como começar">
              <button
                className="entry-option"
                aria-label="Conectar banco"
                aria-describedby="entry-bank-description"
                aria-pressed={method === 'bank'}
                onClick={() => setMethod('bank')}
              >
                <span className="entry-radio" />
                <span className="entry-option-icon">
                  <Building2 size={19} />
                </span>
                <span>
                  <strong>Conectar banco</strong>
                  <p id="entry-bank-description">
                    Autorize seu banco pela Pluggy para trazer saldos, dados dos cartões e
                    lançamentos de contas. A conexão fica na sua banca pessoal.
                  </p>
                </span>
              </button>
              <button
                className="entry-option"
                aria-label="Importar extrato"
                aria-describedby="entry-import-description"
                aria-pressed={method === 'import'}
                onClick={() => setMethod('import')}
              >
                <span className="entry-radio" />
                <span className="entry-option-icon">
                  <FileDown size={19} />
                </span>
                <span>
                  <strong>Importar extrato</strong>
                  <p id="entry-import-description">
                    Arquivo CSV do seu banco ou extrato de conta PDF do Nubank. Você revisa os
                    lançamentos antes de importar.
                  </p>
                </span>
              </button>
            </div>
            <div className="entry-bottom-actions">
              <p>
                <LockKeyhole size={14} /> A Quitanda organiza os dados. Nunca faz pagamentos nem
                transferências.
              </p>
              <Button
                variant="primary"
                onPress={() =>
                  method === 'bank'
                    ? openAccount('register', false, true)
                    : openAccount('register', true)
                }
              >
                Continuar
              </Button>
            </div>
            <p className="entry-account-links">
              Já usa a Quitanda? <button onClick={() => openAccount('login')}>Entrar</button>
              <span>·</span>
              <button onClick={() => openAccount('register')}>Criar conta</button>
            </p>
          </>
        ) : (
          <>
            <header className="entry-heading">
              <h1 id="entry-title">
                {register ? 'Vamos conhecer você' : 'Que bom ter você de volta'}
              </h1>
              <p>
                {invitation
                  ? 'Seu convite continua aqui. Entre para conhecer a Nossa banca.'
                  : importAfterLogin
                    ? 'Crie sua conta ou entre para importar seu extrato com segurança.'
                    : bankAfterLogin
                      ? 'Crie sua conta ou entre para conectar seu banco com segurança.'
                      : 'Sua banca pessoal fica privada. Compartilhe seus planos quando quiser.'}
              </p>
            </header>
            <div className="entry-account-card">
              <AsyncForm
                key={screen}
                submitLabel={register ? 'Criar minha conta' : 'Entrar na Quitanda'}
                onSubmit={async (form) => {
                  await login(
                    {
                      name: value(form, 'name'),
                      email: value(form, 'email'),
                      password: value(form, 'password'),
                    },
                    register,
                  )
                  if (!invitation && importAfterLogin) navigate('/gastos?importar=1')
                  else if (!invitation && bankAfterLogin) navigate('/ajustes?conectar=1')
                }}
              >
                {register && (
                  <Field label="Seu nome">
                    <input
                      name="name"
                      autoComplete="name"
                      required
                      minLength={2}
                      maxLength={80}
                      placeholder="Como podemos chamar você?"
                    />
                  </Field>
                )}
                <Field label="E-mail">
                  <input
                    name="email"
                    type="email"
                    autoComplete="email"
                    required
                    maxLength={254}
                    placeholder="voce@exemplo.com"
                  />
                </Field>
                <Field
                  label="Senha"
                  hint={
                    register ? 'Pelo menos 12 caracteres. Uma frase também funciona.' : undefined
                  }
                >
                  <span className="password-input">
                    <input
                      name="password"
                      type={showPassword ? 'text' : 'password'}
                      autoComplete={register ? 'new-password' : 'current-password'}
                      required
                      minLength={12}
                      maxLength={128}
                      placeholder={register ? 'Crie sua senha' : 'Sua senha'}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword(!showPassword)}
                      aria-label={showPassword ? 'Ocultar senha' : 'Mostrar senha'}
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </span>
                </Field>
              </AsyncForm>
              {register && (
                <p className="legal-consent">
                  Ao criar a conta, você concorda com os <Link to="/termos">Termos de uso</Link> e a{' '}
                  <Link to="/privacidade">Política de privacidade</Link>.
                </p>
              )}
              {error && (
                <p role="alert" className="form-error">
                  {error}
                </p>
              )}
              {!register && <ForgotPassword />}
              {!register && passkeysSupported() && (
                <PasskeySignIn
                  onDone={async () => {
                    await refreshSession()
                    if (!invitation && importAfterLogin) navigate('/gastos?importar=1')
                    else if (!invitation && bankAfterLogin) navigate('/ajustes?conectar=1')
                  }}
                />
              )}
              <p className="entry-account-links">
                {register ? 'Já tem uma conta?' : 'Primeira vez por aqui?'}{' '}
                <button
                  onClick={() => {
                    setShowPassword(false)
                    setScreen(register ? 'login' : 'register')
                  }}
                >
                  {register ? 'Entrar' : 'Criar conta'} <ArrowRight size={14} />
                </button>
              </p>
            </div>
            <div className="entry-account-footer">
              <button onClick={() => setScreen('start')}>
                <ArrowLeft size={14} /> Voltar
              </button>
              <p>
                <ShieldCheck size={15} /> Cada pessoa tem seu login. Você escolhe o que
                compartilhar.
              </p>
            </div>
          </>
        )}
      </section>
    </main>
  )
}
