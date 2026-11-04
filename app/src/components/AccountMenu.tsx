import type { ReactNode } from 'react'
import { Button, MenuTrigger, Menu, MenuItem, Popover, Separator } from 'react-aria-components'
import { useNavigate } from 'react-router'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'

export function AccountMenu({
  children,
  className = '',
  onSearch,
}: {
  children: ReactNode
  className?: string
  onSearch?: () => void
}) {
  const { session, logout, notify } = useApp()
  const { banca, setBanca } = useBanca()
  const navigate = useNavigate()
  return (
    <MenuTrigger>
      <Button className={className} aria-label="Menu da conta">
        {children}
      </Button>
      <Popover className="app-menu" placement="top start">
        <div className="account-menu-heading">
          <strong>{session!.user.name}</strong>
          <small>{session!.user.email}</small>
        </div>
        <Menu
          aria-label="Conta e bancas"
          onAction={async (key) => {
            if (key === 'minha' || key === 'nossa') setBanca(key)
            else if (key === 'search') onSearch?.()
            else if (key === 'logout') {
              try {
                await logout()
                navigate('/')
              } catch (error) {
                notify((error as Error).message)
              }
            } else navigate(key === 'invite' ? '/convidar' : '/ajustes')
          }}
        >
          <MenuItem id="minha">Minha banca {banca === 'minha' ? '✓' : ''}</MenuItem>
          <MenuItem id="nossa">Nossa banca {banca === 'nossa' ? '✓' : ''}</MenuItem>
          <Separator />
          {onSearch && <MenuItem id="search">Buscar</MenuItem>}
          <MenuItem id="settings">Ajustes</MenuItem>
          <MenuItem id="invite">Convidar para a Nossa banca</MenuItem>
          <Separator />
          <MenuItem id="logout">Sair da conta</MenuItem>
        </Menu>
      </Popover>
    </MenuTrigger>
  )
}
