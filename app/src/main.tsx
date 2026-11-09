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
import './index.css'
import './prototype-shell.css'
import './prototype-mobile.css'
import './prototype-entry.css'

applyTheme(readTheme())
/** Numeric fields select their content on focus, so typing replaces the default value, shown in gray until edited. */
document.addEventListener('focusin', (event) => {
  const input = event.target
  if (input instanceof HTMLInputElement && /^(decimal|numeric)$/.test(input.inputMode))
    setTimeout(() => {
      if (document.activeElement === input) input.select()
    })
})

document.addEventListener('input', (event) => {
  if (event.target instanceof HTMLInputElement) event.target.classList.add('edited')
})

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
