import { useState } from 'react'
import { FlaskConical, X } from 'lucide-react'

const isDemo = import.meta.env.VITE_QUITANDA_DEMO === '1'

/** Shown on the sign in screen of the demonstration instance, so nobody mistakes it for real data. */
export function DemoBanner() {
  const [open, setOpen] = useState(true)
  if (!isDemo || !open) return null
  return (
    <div className="demo-banner" role="note">
      <FlaskConical size={15} aria-hidden="true" />
      <strong>Modo demonstração</strong>
      <span>
        Crie uma conta qualquer. Em Conectar banco, escolha o Pluggy Bank e entre com{' '}
        <code>user-ok</code> e <code>password-ok</code> (login do banco de teste, não da Quitanda).
      </span>
      <button
        className="demo-banner-close"
        aria-label="Fechar aviso"
        onClick={() => setOpen(false)}
      >
        <X size={15} aria-hidden="true" />
      </button>
    </div>
  )
}
