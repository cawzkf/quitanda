export type Scope = 'minha' | 'nossa'
export type EntryKind = 'income' | 'expense'
export const categories = [
  'Mercado',
  'Moradia',
  'Transporte',
  'Restaurantes',
  'Saúde',
  'Lazer',
  'Educação',
  'Assinaturas',
  'Dívidas',
  'Salário',
  'Outros',
  'Sem categoria',
] as const
export type User = { id: string; name: string; email: string }
export type Member = User & { role: 'owner' | 'member' }
export type Space = { id: string; name: string; owner_id: string }
export type Entry = {
  id: string
  owner_id: string
  space_id: string | null
  owner_name: string
  kind: EntryKind
  description: string
  category: string
  amount: number
  date: string
  created_at: string
  card_id?: string | null
  import_key?: string | null
  import_identity?: string | null
  bank_account_id?: string | null
  bank_transaction_id?: string | null
  bank_active?: number
}
export type CategoryLimit = { category: string; amount: number }
export type Bill = {
  id: string
  owner_id: string
  space_id: string | null
  owner_name: string
  description: string
  category: string
  amount: number
  due_date: string
  paid_entry_id: string | null
}
export type CreditCard = {
  id: string
  owner_id: string
  space_id: string | null
  owner_name: string
  name: string
  last_four: string
  credit_limit: number
  debt: number
  initial_debt: number
  monthly_rate: number
  due_day: number
  color: string
}
export type Settings = {
  budget: number
  debt_budget: number
  opening_balance: number
  manual_opening_balance?: number
  monthly_income: number
  strategy: 'avalanche' | 'snowball'
}
export type PlanMonth = {
  month: string
  payment: number
  interest: number
  remaining: number
  balances: Record<string, number>
}
export type Plan = {
  months: PlanMonth[]
  totalDebt: number
  totalInterest: number
  totalPaid: number
  paidRatio: number
  feasible: boolean
  payoffDate: string | null
  order: { id: string; name: string; debt: number; monthly_rate: number }[]
}
export type Summary = {
  balance: number
  income: number
  spent: number
  reserved: number
  available: number
  dailyAllowance: number
  daysRemaining: number
  monthRatio: number
  projectedSpending: number
  categories: { name: string; amount: number }[]
  projection: { month: string; income: number; spending: number; balance: number }[]
}
export type Snapshot = {
  user: User
  space: Space | null
  members: Member[]
  scope: Scope
  month: string
  today: string
  /** Selected month only; history is served by dedicated endpoints. */
  entries: Entry[]
  hasEntries: boolean
  bills: Bill[]
  cards: CreditCard[]
  settings: Settings
  categoryLimits: CategoryLimit[]
  bankBalance?: { amount: number; updatedAt: string } | null
  summary: Summary
  plan: Plan
}
export type Session = { user: User; space: Space | null; members: Member[] }
export type ChatMessage = {
  id: string
  role: 'user' | 'assistant'
  content: string
  created_at: string
}
