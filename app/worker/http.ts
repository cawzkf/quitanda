import type { Session, User, Scope } from '../shared/types'
import type { ScopeInfo } from './scope'
import type { FinanceReader } from './snapshot'
export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  PLUGGY_CLIENT_ID?: string
  PLUGGY_CLIENT_SECRET?: string
  PLUGGY_SANDBOX?: string
  /** "true" on the demonstration instance: fictitious banks only. */
  QUITANDA_DEMO?: string
  /** Comma-separated e-mails allowed to use the MeuPluggy connector; unset allows everyone. */
  QUITANDA_MEUPLUGGY_USERS?: string
  /** Resend API key and sender, e.g. "Minha Quitanda <nao-responda@minhaquitanda.com.br>". */
  RESEND_API_KEY?: string
  MAIL_FROM?: string
  PLUGGY_WEBHOOK_SECRET?: string
}
export type HttpContext = {
  request: Request
  db: D1Database
  path: string
  method: string
  url: URL
}
export type AuthorizedContext = HttpContext & {
  env: Env
  user: User
  session: Session
  scope: Scope
  info: ScopeInfo
  month: string
  finance: FinanceReader
}
export const json = (data: unknown, status = 200, headers?: HeadersInit) =>
  Response.json(data, { status, headers })
export const id = () => crypto.randomUUID()
