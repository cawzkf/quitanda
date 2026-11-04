import type { Bill, CreditCard, Entry, Settings, CategoryLimit } from '../../shared/types'
import type { ScopeInfo } from '../scope'
import { defaultSettings, type FinanceReader, type FinancialRecords } from '../snapshot'
export class D1FinanceRepository implements FinanceReader {
  constructor(privateDatabase: D1Database) {
    this.db = privateDatabase
  }
  private db: D1Database
  async load(info: ScopeInfo, month: string): Promise<FinancialRecords> {
    const results = await this.db.batch([
      this.db
        .prepare(
          `SELECT r.*,u.name AS owner_name FROM entries r JOIN users u ON u.id=r.owner_id WHERE ${info.where} AND r.bank_active=1 ORDER BY r.date DESC,r.created_at DESC`,
        )
        .bind(info.value),
      this.db
        .prepare(
          `SELECT r.*,u.name AS owner_name FROM bills r JOIN users u ON u.id=r.owner_id WHERE ${info.where} ORDER BY r.due_date`,
        )
        .bind(info.value),
      this.db
        .prepare(
          `SELECT r.*,u.name AS owner_name FROM cards r JOIN users u ON u.id=r.owner_id WHERE ${info.where} ORDER BY r.name`,
        )
        .bind(info.value),
      this.db
        .prepare(
          'SELECT budget,debt_budget,opening_balance,manual_opening_balance,monthly_income,strategy FROM settings WHERE subject=?',
        )
        .bind(info.subject),
      this.db
        .prepare('SELECT category,amount FROM category_limits WHERE subject=? AND month=?')
        .bind(info.subject, month),
      this.db
        .prepare(
          "SELECT SUM(CASE WHEN active=1 THEN balance ELSE 0 END) AS amount, MIN(last_synced_at) AS updatedAt FROM bank_accounts WHERE owner_id=? AND type='BANK' AND currency='BRL'",
        )
        .bind(info.subject.startsWith('user:') ? info.value : ''),
    ])
    const entries = results[0].results as Entry[]
    const bills = results[1].results as Bill[]
    const cards = results[2].results as CreditCard[]
    const settings = (results[3].results[0] as Settings | undefined) ?? defaultSettings

    const categoryLimits = results[4].results as CategoryLimit[]
    const bank = results[5].results[0] as { amount: number | null; updatedAt: string | null }
    const bankBalance =
      bank?.amount === null || !bank?.updatedAt
        ? null
        : { amount: bank.amount, updatedAt: bank.updatedAt }
    return { entries, bills, cards, settings, categoryLimits, bankBalance }
  }
}
