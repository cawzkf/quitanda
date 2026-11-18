import type {
  Bill,
  CreditCard,
  Entry,
  Session,
  Scope,
  Settings,
  Snapshot,
  CategoryLimit,
  Wish,
} from '../shared/types'
import { calculateSummary, debtPlan, monthDebtReserve, todayInManaus } from './finance'
import type { LedgerTotals } from '../shared/finance'
import { scopeInfo, type ScopeInfo } from './scope'
export const defaultSettings: Settings = {
  budget: 0,
  debt_budget: 0,
  opening_balance: 0,
  monthly_income: 0,
  strategy: 'avalanche',
  debt_mode: 'bills',
}
export interface FinancialRecords {
  entries: Entry[]
  hasEntries: boolean
  totals: LedgerTotals
  bills: Bill[]
  cards: CreditCard[]
  wishes: Wish[]
  settings: Settings
  categoryLimits: CategoryLimit[]
  bankBalance?: { amount: number; updatedAt: string } | null
}
/** The application service depends on records, independently of D1 or HTTP. */
export interface FinanceReader {
  load(info: ScopeInfo, month: string, today: string): Promise<FinancialRecords>
}
export async function getSnapshot(
  reader: FinanceReader,
  session: Session,
  scope: Scope,
  month: string,
): Promise<Snapshot> {
  const today = todayInManaus()
  const { totals, ...records } = await reader.load(scopeInfo(session, scope), month, today)
  return {
    ...session,
    scope,
    month,
    today,
    ...records,
    summary: calculateSummary(
      records.entries,
      records.bills,
      records.settings,
      month,
      today,
      records.bankBalance?.amount,
      totals,
      true,
      monthDebtReserve(records.cards, records.settings, month),
    ),
    plan: debtPlan(records.cards, records.settings, month),
  }
}
