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
