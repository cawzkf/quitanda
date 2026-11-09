import { useState } from 'react'
import { Monitor, Moon, Sun } from 'lucide-react'
import { applyTheme, readTheme, saveTheme, type ThemePreference } from '../state/theme'

const options: { key: ThemePreference; label: string; Icon: typeof Sun }[] = [
  { key: 'claro', label: 'Tema claro', Icon: Sun },
  { key: 'escuro', label: 'Tema escuro', Icon: Moon },
  { key: 'sistema', label: 'Tema do sistema', Icon: Monitor },
]

/** Compact theme chooser; the choice is the same one saved by Settings, so it carries over. */
export function ThemeSwitch({ className = '' }: { className?: string }) {
  const [theme, setTheme] = useState<ThemePreference>(readTheme)
  return (
    <div className={`theme-switch ${className}`} role="group" aria-label="Tema">
      {options.map(({ key, label, Icon }) => (
        <button
          key={key}
          type="button"
          aria-label={label}
          title={label}
          aria-pressed={theme === key}
          onClick={() => {
            setTheme(key)
            saveTheme(key)
            applyTheme(key)
          }}
        >
          <Icon size={16} strokeWidth={1.8} />
        </button>
      ))}
    </div>
  )
}
