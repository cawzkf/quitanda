import { lazy } from 'react'
import { createHashRouter, RouterProvider, useRouteError } from 'react-router'
import { AppShell } from './AppShell'
import { VisaoGeral } from '../screens/visao-geral/VisaoGeral'
const Cards = lazy(() => import('../screens/Cards'))
const Plan = lazy(() => import('../screens/Plan'))
const Projection = lazy(() => import('../screens/Projection'))
const Spending = lazy(() => import('../screens/Spending'))
const Wishes = lazy(() => import('../screens/Wishes'))
const Chat = lazy(() => import('../screens/Chat'))
const Settings = lazy(() => import('../screens/Settings'))
const Invite = lazy(() => import('../screens/Invite'))
function RouteError() {
  const error = useRouteError()
  return (
    <div className="full-loader">
      <h1>Não foi possível abrir esta tela.</h1>
      <p>
        {error instanceof Error ? error.message : 'Volte para a visão geral e tente novamente.'}
      </p>
      <a href="/">Voltar à Quitanda</a>
    </div>
  )
}
const router = createHashRouter([
  {
    path: '/',
    element: <AppShell />,
    errorElement: <RouteError />,
    children: [
      { index: true, element: <VisaoGeral /> },
      { path: 'cartoes', element: <Cards /> },
      { path: 'plano', element: <Plan /> },
      { path: 'projecao', element: <Projection /> },
      { path: 'desejos', element: <Wishes /> },
      { path: 'gastos', element: <Spending /> },
      { path: 'conversar', element: <Chat /> },
      { path: 'ajustes', element: <Settings /> },
      { path: 'convidar', element: <Invite /> },
      {
        path: '*',
        element: (
          <div className="empty-state">
            <h1>Essa página não existe.</h1>
            <a href="#/">Voltar ao início</a>
          </div>
        ),
      },
    ],
  },
])

export function AppRoutes() {
  return <RouterProvider router={router} />
}
