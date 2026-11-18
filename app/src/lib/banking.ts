export type BankingStatus = {
  configured: boolean
  sandbox: boolean
  provider: 'pluggy'
}

export type BankConnection = {
  id: string
  connector_name: string
  status: string
  last_synced_at: string | null
  created_at?: string
  consent_granted_at?: string | null
  consent_expires_at?: string | null
  disconnected_at?: string | null
  products?: string[]
  accounts: {
    id: string
    name: string
    type: string
    currency: string
    balance: number
    number_masked: string | null
    space_id: string | null
  }[]
}

export type BankConnectToken = {
  accessToken: string
  sandbox: boolean
  itemId?: string
  connectorIds?: number[]
}

export const bankStatusLabel = (status: string) => {
  const labels: Record<string, string> = {
    UPDATED: 'Conectado',
    UPDATING: 'Sincronizando',
    CREATED: 'Preparando conexão',
    WAITING_USER_INPUT: 'Precisa da sua autorização',
    WAITING_USER_ACTION: 'Autorize no app do banco',
    LOGIN_ERROR: 'Reconecte seu banco',
    OUTDATED: 'Atualização pendente',
    USER_AUTHORIZATION_PENDING: 'Aguardando autorização no banco',
    ERROR: 'Não foi possível sincronizar',
    CONNECTION_ERROR: 'Não foi possível sincronizar',
    INVALID_CREDENTIALS: 'Reconecte seu banco',
    EXPIRED: 'Consentimento vencido',
  }
  return labels[status] ?? 'Confira sua conexão'
}

export const bankNeedsAuthorization = (status: string) =>
  [
    'WAITING_USER_INPUT',
    'WAITING_USER_ACTION',
    'LOGIN_ERROR',
    'INVALID_CREDENTIALS',
    'USER_AUTHORIZATION_PENDING',
  ].includes(status)

export type AuditEvent = {
  id: string
  connection_id: string | null
  institution: string
  action: 'connect' | 'sync' | 'revoke' | 'expire' | 'purge' | 'denied'
  scope: string[]
  result: 'ok' | 'error' | 'denied'
  detail: string
  created_at: string
}

export const auditActionLabel: Record<AuditEvent['action'], string> = {
  connect: 'Consentimento concedido',
  sync: 'Consulta ao banco',
  revoke: 'Consentimento revogado',
  expire: 'Consentimento vencido',
  purge: 'Dados apagados',
  denied: 'Acesso negado',
}

const productLabels: Record<string, string> = {
  ACCOUNTS: 'Contas e saldos',
  CREDIT_CARDS: 'Cartões de crédito',
  TRANSACTIONS: 'Transações',
  INVESTMENTS: 'Investimentos',
  INVESTMENTS_TRANSACTIONS: 'Movimentos de investimentos',
  LOANS: 'Empréstimos',
  IDENTITY: 'Dados cadastrais',
  PAYMENT_DATA: 'Dados de pagamento',
}
export const productLabel = (product: string) => productLabels[product] ?? product

export const shortDate = (value?: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? new Date(value).toLocaleDateString('pt-BR', { dateStyle: 'short' })
    : null

/** Days until the consent expires; negative when it already has. */
export const consentDaysLeft = (value?: string | null) =>
  value && Number.isFinite(Date.parse(value))
    ? Math.ceil((Date.parse(value) - Date.now()) / 86_400_000)
    : null

export const bankIsSyncing = (status: string) => ['CREATED', 'UPDATING'].includes(status)

export function bankLastSync(value: string | null) {
  if (!value) return 'Ainda sem sincronização'
  const date = new Date(
    value.endsWith('Z') || /[+-]\d\d:\d\d$/.test(value) ? value : `${value.replace(' ', 'T')}Z`,
  )
  return Number.isNaN(date.getTime())
    ? 'Ainda sem sincronização'
    : `Consultado em ${date.toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' })}`
}
