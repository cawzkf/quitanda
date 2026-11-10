import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { AppRoutes } from './app/AppRoutes'
import { BancaProvider } from './state/banca'
import { AppProvider } from './state/AppContext'
import { applyTheme, readTheme } from './state/theme'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/inter/latin-700.css'
import '@fontsource/inter/latin-800.css'
import { inputMoney } from './lib/money'
import './index.css'
import './prototype-shell.css'
import './prototype-mobile.css'
import './prototype-entry.css'

applyTheme(readTheme())

/** A tab left open across a deploy asks for chunks that no longer exist; reload once to get the new build. */
window.addEventListener('vite:preloadError', (event) => {
  try {
    const last = Number(sessionStorage.getItem('quitanda-reloaded-at') ?? 0)
    if (Date.now() - last < 10_000) return
    sessionStorage.setItem('quitanda-reloaded-at', String(Date.now()))
  } catch {
    return
  }
  event.preventDefault()
  window.location.reload()
})
/** Money fields fill from the right like a bank app (5 → 0,05 → 0,52), with thousands dots; the default zero stays gray until edited. */
const isMoney = (target: EventTarget | null): target is HTMLInputElement =>
  target instanceof HTMLInputElement && target.inputMode === 'decimal'
const caretToEnd = (input: HTMLInputElement) =>
  setTimeout(() => {
    if (document.activeElement === input)
      input.setSelectionRange(input.value.length, input.value.length)
  })
document.addEventListener('focusin', (event) => {
  if (isMoney(event.target)) caretToEnd(event.target)
})
document.addEventListener('click', (event) => {
  if (isMoney(event.target)) caretToEnd(event.target)
})
document.addEventListener(
  'input',
  (event) => {
    const input = event.target
    if (!(input instanceof HTMLInputElement)) return
    input.classList.add('edited')
    if (!isMoney(input)) return
    const digits = input.value.replace(/\D/g, '').replace(/^0+/, '').slice(0, 13)
    const negative = input.value.trim().startsWith('-') ? '-' : ''
    input.value = negative + inputMoney(Number(digits || 0))
    input.setSelectionRange(input.value.length, input.value.length)
  },
  true,
)

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BancaProvider>
      <AppProvider>
        <Suspense
          fallback={
            <div className="full-loader" role="status">
              Abrindo tela…
            </div>
          }
        >
          <AppRoutes />
        </Suspense>
      </AppProvider>
    </BancaProvider>
  </StrictMode>,
)
