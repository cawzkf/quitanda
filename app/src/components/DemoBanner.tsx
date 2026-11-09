import { FlaskConical } from 'lucide-react'

const isDemo = import.meta.env.VITE_QUITANDA_DEMO === '1'

/** Shown only on the demonstration instance, so nobody mistakes it for real data. */
export function DemoBanner() {
  if (!isDemo) return null
  return (
    <div className="demo-banner" role="note">
      <FlaskConical size={15} />
      <strong>Modo demonstração</strong>
      <span>
        Crie uma conta qualquer. Em Conectar banco, escolha o Pluggy Bank e entre com{' '}
        <code>user-ok</code> e <code>password-ok</code> (login do banco de teste, não da
        Quitanda).
      </span>
    </div>
  )
}
