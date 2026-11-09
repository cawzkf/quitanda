import { StrictMode, Suspense } from 'react'
import { createRoot } from 'react-dom/client'
import { AppRoutes } from './app/AppRoutes'
import { BancaProvider } from './state/banca'
import { AppProvider } from './state/AppContext'
import { applyTheme, readTheme } from './state/theme'
import { DemoBanner } from './components/DemoBanner'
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
        <DemoBanner />
      </AppProvider>
    </BancaProvider>
  </StrictMode>,
)
