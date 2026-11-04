import { createContext, useContext } from 'react'

export type Banca = 'minha' | 'nossa'

export type BancaContextValue = {
  banca: Banca
  setBanca: (banca: Banca) => void
}

export const BancaContext = createContext<BancaContextValue | null>(null)

export function useBanca(): BancaContextValue {
  const ctx = useContext(BancaContext)
  if (!ctx) throw new Error('useBanca must be used inside BancaProvider')
  return ctx
}
