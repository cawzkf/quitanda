import { navigation } from '../app/navigation'
import { NavLink, useNavigate, useLocation } from 'react-router'
import { UserPlus, House } from 'lucide-react'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { Logo } from './Logo'
import { AccountMenu } from './AccountMenu'

export function BancaSwitch() {
  const { banca, setBanca } = useBanca()
  return (
    <div className="banca-switch" role="group" aria-label="Banca">
      {(['minha', 'nossa'] as const).map((key) => (
        <button key={key} aria-pressed={key === banca} onClick={() => setBanca(key)}>
          {key === 'minha' ? 'Minha banca' : 'Nossa banca'}
        </button>
      ))}
    </div>
  )
}
export function Sidebar({ onSearch }: { onSearch: () => void }) {
  const { session, data } = useApp()
  const { banca } = useBanca()
  const navigate = useNavigate()
  const initials = session!.user.name
    .split(' ')
    .map((part) => part[0])
    .slice(0, 2)
    .join('')
    .toUpperCase()
  const alerts = data?.cards.filter((card) => card.debt > 0).length ?? 0
  return (
    <aside className="sidebar" aria-label="Navegação">
      <img
        className="window-controls"
        src="/figma/traffic-lights.svg"
        width="56"
        height="32"
        alt=""
      />
      <div className="sidebar-brand">
        <Logo />
        <strong>Quitanda</strong>
      </div>
      <BancaSwitch />
      <button type="button" className="sidebar-search" onClick={onSearch}>
        <img src="/figma/icon-search.svg" width="18" height="18" alt="" />
        <span>Buscar</span>
        <kbd>Ctrl K</kbd>
      </button>
      <p className="sidebar-label">GERAL</p>
      <nav>
        {navigation.map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => `nav-row ${isActive ? 'active' : ''}`}
          >
            <img src={`/figma/icon-${item.icon}.svg`} width="18" height="18" alt="" />
            <span>{item.label}</span>
            {item.to === '/cartoes' && alerts > 0 && (
              <span className="nav-alert" aria-label={`${alerts} cartão(s) com saldo devedor`}>
                {alerts}
              </span>
            )}
          </NavLink>
        ))}
      </nav>
      <div className="sidebar-bottom">
        <NavLink to="/ajustes" className={({ isActive }) => `nav-row ${isActive ? 'active' : ''}`}>
          <img src="/figma/icon-settings.svg" width="18" height="18" alt="" />
          <span>Ajustes</span>
        </NavLink>
        <div className="sidebar-account">
          <AccountMenu onSearch={onSearch}>
            <span className="avatar">{initials}</span>
            <span>
              <strong>
                {banca === 'nossa' ? (session?.space?.name ?? 'Nossa banca') : session?.user.name}
              </strong>
              <small>
                {banca === 'nossa'
                  ? session?.members.map((member) => member.name.split(' ')[0]).join(' e ')
                  : 'Sua conta pessoal'}
              </small>
            </span>
          </AccountMenu>
          <button
            className="invite-button"
            aria-label="Convidar para a Nossa banca"
            onClick={() => navigate('/convidar')}
          >
            <UserPlus size={15} />
          </button>
        </div>
      </div>
    </aside>
  )
}
export function MobileHeader({ onSearch }: { onSearch: () => void }) {
  const { session } = useApp()
  const { banca } = useBanca()
  const location = useLocation()
  if (!['/', '/cartoes'].includes(location.pathname)) return null
  const initials =
    banca === 'nossa'
      ? session!.members
          .map((member) => member.name[0])
          .slice(0, 2)
          .join('')
      : session!.user.name[0]
  return (
    <div className="mobile-header">
      <BancaSwitch />
      <AccountMenu className="mobile-account avatar" onSearch={onSearch}>
        {initials.toUpperCase()}
      </AccountMenu>
    </div>
  )
}
export function MobileNav() {
  return (
    <nav className="mobile-nav" aria-label="Navegação no celular">
      {navigation
        .filter((item) => item.to !== '/projecao')
        .map((item) => (
          <NavLink
            key={item.to}
            to={item.to}
            end={item.to === '/'}
            className={({ isActive }) => (isActive ? 'active' : '')}
          >
            {item.to === '/' ? (
              <House size={22} strokeWidth={1.7} />
            ) : (
              <img src={`/figma/icon-${item.icon}.svg`} width="18" height="18" alt="" />
            )}
            <span>{item.mobile}</span>
          </NavLink>
        ))}
    </nav>
  )
}
