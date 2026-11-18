export type Scope = 'minha' | 'nossa'
export type EntryKind = 'income' | 'expense'
export const categories = [
  'Mercado',
  'Moradia',
  'Transporte',
  'Restaurantes',
  'Saúde',
  'Estética',
  'Lazer',
  'Educação',
  'Assinaturas',
  'Dívidas',
  'Investimentos',
  'Movimentação interna',
  'Salário',
  'Outros',
  'Sem categoria',
] as const
export type User = { id: string; name: string; email: string; email_verified?: boolean }
export type Member = User & { role: 'owner' | 'member'; share_personal?: number }
export type Space = { id: string; name: string; owner_id: string }
export type Entry = {
  id: string
  owner_id: string
  space_id: string | null
  /** 1 keeps a personal record out of the shared banca even when the owner shows it. */
  hidden?: number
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
  /** Card purchase the bank still lists as pending; replaced on every sync. */
  bank_pending?: number
  /** Card installment such as "3/10"; from the second one on it is charged in its bill month. */
  installment?: string | null
  /** 1 marks a one-off expense: it counts in the month but not in the spending pace. */
  one_off?: number
}
export type CategoryLimit = { category: string; amount: number }
export type Bill = {
  id: string
  owner_id: string
  space_id: string | null
  /** 1 keeps a personal record out of the shared banca even when the owner shows it. */
  hidden?: number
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
  /** 1 keeps a personal record out of the shared banca even when the owner shows it. */
  hidden?: number
  owner_name: string
  name: string
  last_four: string
  credit_limit: number
  debt: number
  initial_debt: number
  monthly_rate: number
  due_day: number
  closing_day?: number | null
  color: string
  bank_account_id?: string | null
  /** Bank-linked cards only: open bill first, then bills committed by installments. */
  bills?:
    | {
        month: string
        amount: number
        items?: { description: string; amount: number; installment?: string }[]
      }[]
    | null
}
export type Wish = {
  id: string
  owner_id: string
  space_id: string | null
  /** 1 keeps a personal wish out of the shared banca even when the owner shows it. */
  hidden?: number
  owner_name: string
  name: string
  price: number
  /** 1 means paying at once. */
  installments: number
  monthly_rate: number
  /** Price when paying at once, to reveal the interest hidden in "no interest" installments. */
  cash_price?: number | null
  card_id: string | null
  target_date: string
  link: string
  note: string
  simulate: number
}
export type DebtMode = 'bills' | 'early'
export type Settings = {
  budget: number
  debt_budget: number
  opening_balance: number
  manual_opening_balance?: number
  monthly_income: number
  strategy: 'avalanche' | 'snowball'
  /** bills follows what is due each month; early spends the whole reserve on the debt. */
  debt_mode?: DebtMode
}
export type PlanMonth = {
  month: string
  payment: number
  /** Bills already due in this month, when following them. */
  committed?: number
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
  wishes: Wish[]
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
