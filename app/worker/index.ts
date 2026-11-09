import { authenticate, rateLimit } from './auth'
import { HttpError } from './errors'
import { type Env, type AuthorizedContext, json } from './http'
import { getSession } from './session'
import { scopeInfo, scopeOf } from './scope'
import { todayInManaus } from './finance'
import { D1FinanceRepository } from './repositories/D1FinanceRepository'
import { publicAuth, accountRoutes } from './routes/auth'
import { passkeyPublic, passkeyRoutes } from './routes/passkeys'
import { accountDeletionRoutes } from './routes/account'
import { emailPublic, emailRoutes } from './routes/email'
import { spaceRoutes } from './routes/spaces'
import { ledgerRoutes } from './routes/ledger'
import { chatRoutes } from './routes/chat'
import { spendingRoutes } from './routes/spending'
import { bankingRoutes, bankingWebhook } from './routes/banking'
import { pollConnections } from './banking/service'

async function api(request: Request, env: Env): Promise<Response> {
  const url = new URL(request.url)
  const context = {
    request,
    db: env.DB,
    url,
    path: url.pathname.replace(/\/$/, ''),
    method: request.method,
  }
  if (!['GET', 'POST', 'PATCH', 'DELETE'].includes(context.method))
    throw new HttpError(405, 'Método não permitido.')
  if (context.method !== 'GET') {
    if (
      request.headers.get('origin') !== url.origin ||
      request.headers.get('sec-fetch-site') === 'cross-site'
    )
      throw new HttpError(403, 'Origem da solicitação não autorizada.')
  }
  if (context.path === '/api/health' && context.method === 'GET') return json({ ok: true })
  const publicResponse =
    (await publicAuth(context, env)) ??
    (await passkeyPublic(context)) ??
    (await emailPublic(context, env))
  if (publicResponse) return publicResponse
  const user = await authenticate(request, env.DB)
  const session = await getSession(env.DB, user)
  const scope = scopeOf(url.searchParams.get('scope') ?? 'minha')
  const month = url.searchParams.get('month') ?? todayInManaus().slice(0, 7)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month) || month < '1900-01' || month > '2200-12')
    throw new HttpError(400, 'Mês inválido.')
  await rateLimit(env.DB, `user:${user.id}`, 300, 60)
  const authorized: AuthorizedContext = {
    ...context,
    env,
    user,
    session,
    scope,
    info: scopeInfo(session, scope),
    month,
    finance: new D1FinanceRepository(env.DB),
  }
  for (const handler of [
    bankingRoutes,
    accountRoutes,
    accountDeletionRoutes,
    emailRoutes,
    passkeyRoutes,
    spaceRoutes,
    spendingRoutes,
    ledgerRoutes,
    chatRoutes,
  ]) {
    const response = await handler(authorized)
    if (response) return response
  }
  throw new HttpError(404, 'Rota não encontrada.')
}
export default {
  async fetch(request: Request, env: Env, execution: ExecutionContext): Promise<Response> {
    if (!new URL(request.url).pathname.match(/^\/api(?:\/|$)/)) return env.ASSETS.fetch(request)
    try {
      const response =
        new URL(request.url).pathname === '/api/banking/webhook'
          ? await bankingWebhook(request, env, execution)
          : await api(request, env)
      response.headers.set('Cache-Control', 'no-store')
      response.headers.set('X-Content-Type-Options', 'nosniff')
      response.headers.set('Referrer-Policy', 'no-referrer')
      return response
    } catch (error) {
      if (!(error instanceof HttpError))
        console.error('API request failed', {
          path: new URL(request.url).pathname,
          error: error instanceof Error ? error.message : 'Unknown error',
        })
      return json(
        {
          error:
            error instanceof HttpError
              ? error.message
              : 'Não foi possível concluir a operação. Tente novamente.',
        },
        error instanceof HttpError ? error.status : 500,
        { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' },
      )
    }
  },
  scheduled(_controller: ScheduledController, env: Env, execution: ExecutionContext) {
    execution.waitUntil(pollConnections(env))
  },
}
