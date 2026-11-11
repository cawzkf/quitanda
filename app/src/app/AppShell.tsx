import { navigation } from './navigation'
import { useEffect, useState, type ReactNode } from 'react'
import { Link, Outlet, useLocation, useNavigate } from 'react-router'
import { RefreshCw, Search } from 'lucide-react'
import { MobileHeader, MobileNav, Sidebar } from '../components/Sidebar'
import { Button } from '../components/ui/Button'
import { Modal } from '../components/ui/Modal'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { localToday, money } from '../lib/money'
import { Auth } from '../screens/Auth'
import { EmailAction } from '../screens/EmailAction'
import { Legal } from '../screens/Legal'
import type { Entry } from '../../shared/types'

/** Entries are searched on the server so results cover the whole history, not only the month. */
function SearchDialog({ onClose }: { onClose: () => void }) {
  const { query: fetchScoped, setMonth } = useApp()
  const [query, setQuery] = useState('')
  const [found, setFound] = useState<{ query: string; entries: Entry[] }>({
    query: '',
    entries: [],
  })
  const navigate = useNavigate()
  const filter = (text: string) =>
    text.toLocaleLowerCase('pt-BR').includes(query.toLocaleLowerCase('pt-BR'))
  const term = query.trim()
  useEffect(() => {
    if (!term) return
    const request = new AbortController()
    const timer = setTimeout(() => {
      fetchScoped<Entry[]>(`/entries/search?q=${encodeURIComponent(term)}`, request.signal)
        .then((entries) => setFound({ query: term, entries }))
        .catch(() => undefined)
    }, 200)
    return () => {
      clearTimeout(timer)
      request.abort()
    }
  }, [term, fetchScoped])
  const entries = term && found.query === term ? found.entries : []
  return (
    <Modal title="Buscar na sua banca" onClose={onClose}>
      <div className="search-input">
        <Search size={18} />
        <input
          autoFocus
          aria-label="Buscar telas ou lançamentos"
          placeholder="Telas, gastos, receitas…"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </div>
      <div className="search-results">
        {navigation
          .filter((item) => filter(item.label))
          .map((item) => (
            <button
              key={item.to}
              onClick={() => {
                navigate(item.to)
                onClose()
              }}
            >
              <img src={`/figma/icon-${item.icon}.svg`} width="18" height="18" alt="" />
              {item.label}
              <span>Ir para tela →</span>
            </button>
          ))}
        {query &&
          entries.map((entry) => (
            <button
              key={entry.id}
              onClick={() => {
                setMonth(entry.date.slice(0, 7))
                navigate(`/gastos?busca=${encodeURIComponent(entry.description)}`)
                onClose()
              }}
            >
              <span>
                {entry.description}
                <small>{entry.category}</small>
              </span>
              <strong>{money(entry.amount)}</strong>
            </button>
          ))}
        {query && !entries.length && !navigation.some((item) => filter(item.label)) && (
          <p className="muted p-4">Nenhum resultado nesta banca.</p>
        )}
      </div>
    </Modal>
  )
}
export function AppShell() {
  const { session, booting, loading, error, reload, notice, data, month, setMonth } = useApp()
  const { banca } = useBanca()
  const location = useLocation()
  const currentMonth = localToday().slice(0, 7)
  useEffect(() => {
    if (location.pathname !== '/gastos' && month !== currentMonth) setMonth(currentMonth)
  }, [location.pathname, month, currentMonth, setMonth])
  const [search, setSearch] = useState(false)
  useEffect(() => {
    const keydown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setSearch((previous) => !previous)
      }
    }
    window.addEventListener('keydown', keydown)
    return () => window.removeEventListener('keydown', keydown)
  }, [])
  if (location.pathname === '/privacidade' || location.pathname === '/termos') return <Legal />
  if (booting)
    return (
      <div className="full-loader" role="status">
        <span className="spinner" />
        Abrindo sua banca…
      </div>
    )
  if (location.pathname === '/confirmar-email' || location.pathname === '/redefinir-senha')
    return <EmailAction />
  if (!session)
    return (
      <>
        <Auth />
        {notice && (
          <div role="status" className="toast">
            {notice}
          </div>
        )}
      </>
    )
  return (
    <div
      className={`app-shell prototype-app route-${location.pathname.slice(1) || 'inicio'} ${location.pathname === '/gastos' ? 'spending-route' : ''}`}
    >
      <a
        href="#main-content"
        className="skip-link"
        onClick={(event) => {
          event.preventDefault()
          document.getElementById('main-content')?.focus()
        }}
      >
        Pular para o conteúdo
      </a>
      <Sidebar onSearch={() => setSearch(true)} />
      <div className="app-main">
        <MobileHeader onSearch={() => setSearch(true)} />
        <main id="main-content" tabIndex={-1} className="page-content">
          {loading && data && (
            <div className="refresh-indicator" role="status">
              Atualizando…
            </div>
          )}
          {error && (
            <div className="error-banner" role="alert">
              <span>{error}</span>
              <Button onPress={() => void reload()}>
                <RefreshCw size={14} />
                Tentar novamente
              </Button>
            </div>
          )}
          {!data || data.scope !== banca ? (
            !error && (
              <div className="page-loader" role="status">
                <span className="spinner" />
                Carregando seus dados…
              </div>
            )
          ) : (
            <>
              {banca === 'nossa' && !session.space && (
                <div className="info-banner">
                  <span>
                    <strong>Seus planos podem ser compartilhados.</strong> Crie uma banca ou entre
                    com um convite. Vocês não precisam de conta conjunta no banco.
                  </span>
                  <Link to="/convidar">Começar →</Link>
                </div>
              )}
              <Outlet />
            </>
          )}
        </main>
      </div>
      <MobileNav />
      {search && <SearchDialog onClose={() => setSearch(false)} />}
      {notice && (
        <div role="status" className="toast">
          {notice}
        </div>
      )}
    </div>
  )
}
export function PageHeader({
  title,
  subtitle,
  actions,
}: {
  title: string
  subtitle: string
  actions?: ReactNode
}) {
  return (
    <header className="page-header">
      <div>
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {actions && <div className="page-header-actions">{actions}</div>}
    </header>
  )
}
