import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import type { Session, Snapshot } from '../../shared/types'
import { api, ApiError } from '../lib/api'
import { localToday } from '../lib/money'
import { useBanca } from './bancaContext'
import { AppContext, type AppState } from './useApp'

export function AppProvider({ children }: { children: ReactNode }) {
  const { banca } = useBanca()
  const [session, setSession] = useState<Session | null>(null)
  const [booting, setBooting] = useState(true)
  const [snapshot, setSnapshot] = useState<Snapshot | null>(null)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [month, setMonth] = useState(localToday().slice(0, 7))
  const [notice, setNotice] = useState('')
  const noticeTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const activeRequest = useRef<AbortController | null>(null)
  const sessionId = session?.user.id
  const spaceId = session?.space?.id
  const notify = useCallback((message: string) => {
    setNotice(message)
    if (noticeTimer.current) clearTimeout(noticeTimer.current)
    noticeTimer.current = setTimeout(() => setNotice(''), 5000)
  }, [])
  const refreshSession = useCallback(async () => {
    setSession(await api<Session>('/auth/session'))
  }, [])
  useEffect(() => {
    const controller = new AbortController()
    api<Session>('/auth/session', 'GET', undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setSession(result)
      })
      .catch((error) => {
        if (!(error instanceof ApiError && error.status === 401) && error.name !== 'AbortError')
          setError(error.message)
      })
      .finally(() => {
        if (!controller.signal.aborted) setBooting(false)
      })
    const expired = () => {
      activeRequest.current?.abort()
      setSession(null)
      setSnapshot(null)
      notify('Sua sessão expirou. Entre novamente.')
    }
    window.addEventListener('session-expired', expired)
    return () => {
      controller.abort()
      window.removeEventListener('session-expired', expired)
    }
  }, [notify])
  const reload = useCallback(async () => {
    if (!sessionId) return
    activeRequest.current?.abort()
    const controller = new AbortController()
    activeRequest.current = controller
    setLoading(true)
    setError('')
    try {
      const next = await api<Snapshot>(
        `/state?scope=${banca}&month=${month}`,
        'GET',
        undefined,
        controller.signal,
      )
      if (controller.signal.aborted) return
      setSnapshot(next)
      setSession((previous) => {
        if (!previous || previous.user.id !== sessionId) return previous
        const membershipChanged =
          next.space?.id !== spaceId ||
          JSON.stringify(previous.members) !== JSON.stringify(next.members)
        return membershipChanged || JSON.stringify(previous.user) !== JSON.stringify(next.user)
          ? { user: next.user, space: next.space, members: next.members }
          : previous
      })
    } catch (error) {
      if (!controller.signal.aborted) setError((error as Error).message)
    } finally {
      if (!controller.signal.aborted) setLoading(false)
    }
  }, [sessionId, spaceId, banca, month])
  useEffect(() => {
    // Starts the external request for this authenticated scope; its controller is cancelled on scope changes.
    // oxlint-disable-next-line react/set-state-in-effect
    void reload()
    const currentRequest = activeRequest.current
    return () => currentRequest?.abort()
  }, [reload])
  useEffect(() => {
    const onFocus = () => {
      if (document.visibilityState === 'visible' && sessionId) void reload()
    }
    window.addEventListener('focus', onFocus)
    const timer = setInterval(onFocus, 60_000)
    return () => {
      window.removeEventListener('focus', onFocus)
      clearInterval(timer)
    }
  }, [reload, sessionId])
  const login: AppState['login'] = async (body, register) => {
    setError('')
    setSession(await api<Session>(register ? '/auth/register' : '/auth/login', 'POST', body))
  }
  const logout = async () => {
    await api('/auth/logout', 'POST', {})
    activeRequest.current?.abort()
    setSession(null)
    setSnapshot(null)
    setMonth(localToday().slice(0, 7))
  }
  const scoped = useCallback(
    (path: string) => {
      const url = new URL(path, 'https://quitanda.invalid')
      url.searchParams.set('scope', banca)
      url.searchParams.set('month', month)
      return url.pathname + url.search
    },
    [banca, month],
  )
  const mutate = async <T,>(path: string, method: string, body?: unknown) => {
    const result = await api<T>(scoped(path), method, body)
    await reload()
    return result
  }
  const query = useCallback(
    <T,>(path: string, signal?: AbortSignal) => api<T>(scoped(path), 'GET', undefined, signal),
    [scoped],
  )
  const data =
    snapshot &&
    snapshot.user.id === sessionId &&
    snapshot.scope === banca &&
    snapshot.month === month &&
    snapshot.space?.id === spaceId
      ? snapshot
      : null
  return (
    <AppContext.Provider
      value={{
        session,
        booting,
        data,
        loading,
        error,
        month,
        setMonth,
        reload,
        login,
        logout,
        refreshSession,
        mutate,
        query,
        notice,
        notify,
      }}
    >
      {children}
    </AppContext.Provider>
  )
}
