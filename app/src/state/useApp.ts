import { createContext, useContext } from 'react'
import type { Session, Snapshot } from '../../shared/types'
export type AppState = {
  session: Session | null
  booting: boolean
  data: Snapshot | null
  loading: boolean
  error: string
  month: string
  setMonth: (month: string) => void
  reload: () => Promise<void>
  login: (
    body: { email: string; password: string; name?: string },
    register: boolean,
  ) => Promise<void>
  logout: () => Promise<void>
  refreshSession: () => Promise<void>
  mutate: <T>(path: string, method: string, body?: unknown) => Promise<T>
  /** Scoped GET that leaves the snapshot untouched. */
  query: <T>(path: string, signal?: AbortSignal) => Promise<T>
  notice: string
  notify: (message: string) => void
}
export const AppContext = createContext<AppState | null>(null)
export function useApp() {
  const context = useContext(AppContext)
  if (!context) throw new Error('useApp requires AppProvider')
  return context
}
