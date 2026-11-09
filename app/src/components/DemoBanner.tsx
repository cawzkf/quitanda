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
        Dados fictícios. Para conectar, use o Pluggy Bank: usuário <code>user-ok</code>, senha{' '}
        <code>password-ok</code>.
      </span>
    </div>
  )
}
