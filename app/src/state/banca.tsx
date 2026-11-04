import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { BancaContext, type Banca } from './bancaContext'

/** Ctrl+1 and Ctrl+2 (Cmd on macOS) switch between the personal and the joint account. */
export function BancaProvider({ children }: { children: ReactNode }) {
  const [banca, setBanca] = useState<Banca>('minha')

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey)) return
      if (event.key === '1') {
        event.preventDefault()
        setBanca('minha')
      }
      if (event.key === '2') {
        event.preventDefault()
        setBanca('nossa')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const value = useMemo(() => ({ banca, setBanca }), [banca])
  return <BancaContext.Provider value={value}>{children}</BancaContext.Provider>
}
