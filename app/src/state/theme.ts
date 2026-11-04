export type ThemePreference = 'claro' | 'escuro' | 'sistema'
let previousListener: (() => void) | undefined

export function readTheme(): ThemePreference {
  try {
    const value = localStorage.getItem('quitanda-theme')
    return value === 'claro' || value === 'escuro' ? value : 'sistema'
  } catch {
    return 'sistema'
  }
}

export function saveTheme(preference: ThemePreference) {
  try {
    localStorage.setItem('quitanda-theme', preference)
  } catch {
    /* Theme still applies when storage is unavailable. */
  }
  window.dispatchEvent(new CustomEvent('quitanda-theme', { detail: preference }))
}

/** Applies the theme on <html> and keeps following the OS while the preference is "sistema". */
export function applyTheme(preference: ThemePreference): () => void {
  previousListener?.()
  const media = window.matchMedia('(prefers-color-scheme: dark)')
  const apply = () => {
    const dark = preference === 'escuro' || (preference === 'sistema' && media.matches)
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  }
  apply()
  media.addEventListener('change', apply)
  const cleanup = () => media.removeEventListener('change', apply)
  previousListener = cleanup
  return cleanup
}
