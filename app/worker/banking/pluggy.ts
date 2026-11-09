/** MeuPluggy connector: trial credentials reach the user's own real accounts through it. */
export const MEU_PLUGGY_ID = 200

export type PluggyConnector = {
  id: number
  name: string
  isOpenFinance: boolean
  isSandbox: boolean
  [key: string]: unknown
}
export type PluggyItem = {
  id: string
  clientUserId: string | null
  status: string
  executionStatus: string
  connector: PluggyConnector
  lastUpdatedAt?: string | null
  [key: string]: unknown
}
export type PluggyAccount = {
  id: string
  itemId: string
  name: string
  type: string
  balance: number
  currencyCode: string
  number?: string | null
  creditData?: Record<string, unknown> | null
  [key: string]: unknown
}
export type PluggyTransaction = {
  id: string
  accountId: string
  description: string
  amount: number
  date: string
  currencyCode: string
  type: string
  status: string
  providerId?: string | null
  [key: string]: unknown
}

/** Carries only application-safe messages; never include an upstream response body. */
export class PluggyError extends Error {
  status: number
  providerStatus: number | null
  constructor(message: string, status = 502, providerStatus: number | null = null) {
    super(message)
    this.name = 'PluggyError'
    this.status = status
    this.providerStatus = providerStatus
  }
}

const origin = 'https://api.pluggy.ai'
const maxPages = 100
const maxRows = 50_000
const invalid = () => new PluggyError('O provedor retornou dados bancários inválidos.')
function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw invalid()
  return value as Record<string, unknown>
}
function string(value: unknown): string {
  if (typeof value !== 'string' || !value.trim() || value.length > 4096) throw invalid()
  return value
}
function identifier(value: string) {
  if (!/^[a-zA-Z0-9_-]{1,128}$/.test(value)) throw invalid()
  return value
}
function connector(value: unknown): PluggyConnector {
  const row = object(value)
  if (!Number.isSafeInteger(row.id) || (row.id as number) < 1) throw invalid()
  return {
    ...row,
    id: row.id as number,
    name: string(row.name),
    isOpenFinance: row.isOpenFinance === true,
    isSandbox: row.isSandbox === true,
  }
}
function account(value: unknown, itemId: string): PluggyAccount {
  const row = object(value)
  if (row.itemId !== itemId || typeof row.balance !== 'number' || !Number.isFinite(row.balance))
    throw invalid()
  return {
    ...row,
    id: identifier(string(row.id)),
    itemId,
    name: string(row.name),
    type: string(row.type),
    balance: row.balance,
    currencyCode: string(row.currencyCode),
    number: typeof row.number === 'string' ? row.number : null,
    creditData: row.creditData == null ? null : object(row.creditData),
  }
}
function transaction(value: unknown, accountId: string): PluggyTransaction {
  const row = object(value)
  if (row.accountId !== accountId || typeof row.amount !== 'number' || !Number.isFinite(row.amount))
    throw invalid()
  return {
    ...row,
    id: identifier(string(row.id)),
    accountId,
    description: string(row.description),
    amount: row.amount,
    date: string(row.date),
    currencyCode: string(row.currencyCode),
    type: string(row.type),
    status: string(row.status),
    providerId: row.providerId == null ? null : string(row.providerId),
  }
}

/** Server-only adapter. The host and paths never come from runtime configuration. */
export class PluggyClient {
  private credentials: { clientId: string; clientSecret: string }
  private fetcher: typeof fetch
  private apiKey: string | null = null
  private expiresAt = 0
  private authenticating: Promise<string> | null = null
  private connectorCache = new Map<number, { value: PluggyConnector; expiresAt: number }>()

  constructor(
    credentials: { clientId: string; clientSecret: string },
    fetcher: typeof fetch = fetch,
  ) {
    if (!credentials.clientId?.trim() || !credentials.clientSecret?.trim())
      throw new PluggyError('A integração bancária ainda não foi configurada.', 503)
    this.credentials = credentials
    // Workers' native fetch requires the global receiver when stored on an adapter.
    this.fetcher = fetcher.bind(globalThis)
  }

  private async request(
    path: string,
    init: RequestInit = {},
    authenticate = true,
  ): Promise<unknown> {
    if (!path.startsWith('/') || path.startsWith('//') || path.includes('\\')) throw invalid()
    const headers = new Headers(init.headers)
    if (authenticate) headers.set('X-API-KEY', await this.authenticate())
    if (init.body !== undefined) headers.set('Content-Type', 'application/json')
    let response: Response
    try {
      response = await this.fetcher(`${origin}${path}`, {
        ...init,
        headers,
        // Workers supports manual/follow. Never follow a redirect carrying credentials.
        redirect: 'manual',
        signal: AbortSignal.timeout(15_000),
      })
    } catch {
      throw new PluggyError('Não foi possível acessar o provedor bancário. Tente novamente.')
    }
    if (!response.ok) {
      if (response.status === 401) {
        this.apiKey = null
        this.expiresAt = 0
      }
      throw new PluggyError(
        response.status === 429
          ? 'O provedor limitou as atualizações. Aguarde antes de tentar novamente.'
          : response.status === 404
            ? 'Conexão bancária não encontrada no provedor.'
            : 'O provedor bancário não concluiu a operação. Tente novamente.',
        response.status === 404 || response.status === 429 ? response.status : 502,
        response.status,
      )
    }
    if (response.status === 204) return null
    try {
      const body = await response.text()
      if (!body.trim()) return null
      if (body.length > 8_000_000) throw invalid()
      return JSON.parse(body) as unknown
    } catch {
      throw invalid()
    }
  }

  private async authenticate(): Promise<string> {
    if (this.apiKey && this.expiresAt > Date.now()) return this.apiKey
    if (!this.authenticating) {
      this.authenticating = (async () => {
        const result = object(
          await this.request(
            '/auth',
            { method: 'POST', body: JSON.stringify(this.credentials) },
            false,
          ),
        )
        this.apiKey = string(result.apiKey)
        this.expiresAt = Date.now() + 115 * 60_000
        return this.apiKey
      })().finally(() => {
        this.authenticating = null
      })
    }
    return this.authenticating
  }

  async createConnectToken(userId: string, itemId?: string): Promise<{ accessToken: string }> {
    const result = object(
      await this.request('/connect_token', {
        method: 'POST',
        body: JSON.stringify({
          ...(itemId ? { itemId: identifier(itemId) } : {}),
          options: { clientUserId: string(userId), avoidDuplicates: true },
        }),
      }),
    )
    return { accessToken: string(result.accessToken) }
  }

  async getItem(itemId: string): Promise<PluggyItem> {
    const result = object(await this.request(`/items/${identifier(itemId)}`))
    if (
      result.id !== itemId ||
      (result.clientUserId !== null && typeof result.clientUserId !== 'string')
    )
      throw invalid()
    return {
      ...result,
      id: itemId,
      clientUserId: result.clientUserId,
      status: string(result.status),
      executionStatus: string(result.executionStatus),
      // Item payloads may embed a reduced connector. Verify its environment in the catalog.
      connector: await this.getConnector(connector(result.connector).id),
      lastUpdatedAt: result.lastUpdatedAt == null ? null : string(result.lastUpdatedAt),
    }
  }

  private async pages(path: string): Promise<unknown[]> {
    const rows: unknown[] = []
    for (let page = 1; page <= maxPages; page++) {
      const separator = path.includes('?') ? '&' : '?'
      const result = object(await this.request(`${path}${separator}page=${page}`))
      if (!Array.isArray(result.results)) throw invalid()
      rows.push(...result.results)
      if (rows.length > maxRows) throw invalid()
      const totalPages = result.totalPages ?? 1
      if (
        !Number.isSafeInteger(totalPages) ||
        (totalPages as number) < 0 ||
        (totalPages as number) > maxPages
      )
        throw invalid()
      if (page >= (totalPages as number)) return rows
    }
    throw invalid()
  }

  async listConnectors(sandbox = false): Promise<PluggyConnector[]> {
    const rows = await this.pages(
      sandbox ? '/connectors?sandbox=true' : '/connectors?isOpenFinance=true&sandbox=false',
    )
    const connectors = rows.map(connector)
    for (const value of connectors)
      this.connectorCache.set(value.id, { value, expiresAt: Date.now() + 300_000 })
    return connectors.filter((row) =>
      sandbox ? row.isSandbox || row.id === MEU_PLUGGY_ID : row.isOpenFinance && !row.isSandbox,
    )
  }

  async getConnector(connectorId: number): Promise<PluggyConnector> {
    if (!Number.isSafeInteger(connectorId) || connectorId < 1) throw invalid()
    const cached = this.connectorCache.get(connectorId)
    if (cached && cached.expiresAt > Date.now()) return cached.value
    const row = object(await this.request(`/connectors/${connectorId}`))
    if (
      row.id !== connectorId ||
      typeof row.isOpenFinance !== 'boolean' ||
      typeof row.isSandbox !== 'boolean'
    )
      throw invalid()
    const value = connector(row)
    this.connectorCache.set(connectorId, { value, expiresAt: Date.now() + 300_000 })
    return value
  }

  async getAccounts(itemId: string): Promise<PluggyAccount[]> {
    const rows = await this.pages(`/accounts?itemId=${identifier(itemId)}`)
    return rows.map((row) => account(row, itemId))
  }

  async getTransactions(
    accountId: string,
    from?: string,
    to?: string,
  ): Promise<PluggyTransaction[]> {
    identifier(accountId)
    const query = new URLSearchParams({ accountId })
    for (const [key, value] of [
      ['dateFrom', from],
      ['dateTo', to],
    ] as const) {
      if (!value) continue
      if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) throw invalid()
      query.set(key, value)
    }
    let next: string | null = `?${query}`
    const seen = new Set<string>()
    const rows: PluggyTransaction[] = []
    for (let page = 0; next !== null && page < maxPages; page++) {
      if (!next.startsWith('?') || next.includes('#') || next.includes('\\') || seen.has(next))
        throw invalid()
      const nextQuery = new URLSearchParams(next.slice(1))
      if (nextQuery.getAll('accountId').length !== 1 || nextQuery.get('accountId') !== accountId)
        throw invalid()
      seen.add(next)
      const result = object(await this.request(`/v2/transactions${next}`))
      if (
        !Array.isArray(result.results) ||
        (result.next !== null && typeof result.next !== 'string')
      )
        throw invalid()
      rows.push(...result.results.map((row) => transaction(row, accountId)))
      next = result.next
      if (rows.length > 500 || (rows.length === 500 && next !== null))
        throw new PluggyError(
          'O período possui mais de 500 transações. Importe um extrato para revisar o histórico.',
          409,
        )
    }
    if (next !== null) throw invalid()
    return rows
  }

  async refreshItem(itemId: string): Promise<unknown> {
    return this.request(`/items/${identifier(itemId)}`, { method: 'PATCH', body: '{}' })
  }

  async deleteItem(itemId: string): Promise<void> {
    await this.request(`/items/${identifier(itemId)}`, { method: 'DELETE' })
  }
}
