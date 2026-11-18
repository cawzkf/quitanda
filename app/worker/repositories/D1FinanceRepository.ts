import type { Bill, CreditCard, Entry, Settings, CategoryLimit, Wish } from '../../shared/types'
import type { ScopeInfo } from '../scope'
import { addMonths, manualCardBills } from '../../shared/finance'
import { defaultSettings, type FinanceReader, type FinancialRecords } from '../snapshot'
export class D1FinanceRepository implements FinanceReader {
  constructor(privateDatabase: D1Database) {
    this.db = privateDatabase
  }
  private db: D1Database
  /** Loads one month of entries; the balance comes from SQL totals over the whole history. */
  async load(info: ScopeInfo, month: string, today: string): Promise<FinancialRecords> {
    const results = await this.db.batch([
      this.db
        .prepare(
          `SELECT r.*,u.name AS owner_name FROM entries r JOIN users u ON u.id=r.owner_id WHERE ${info.where} AND r.bank_active=1 AND r.date>=? AND r.date<? ORDER BY r.date DESC,r.created_at DESC`,
        )
        .bind(info.value, `${month}-01`, `${addMonths(month, 1)}-01`),
      this.db
        .prepare(
          `SELECT COALESCE(SUM(CASE WHEN r.date<=? AND r.card_id IS NULL THEN CASE WHEN r.kind='income' THEN r.amount ELSE -r.amount END ELSE 0 END),0) AS net, COALESCE(SUM(CASE WHEN r.date<=? AND r.bank_account_id IS NULL AND r.card_id IS NULL THEN CASE WHEN r.kind='income' THEN r.amount ELSE -r.amount END ELSE 0 END),0) AS manualNet, COUNT(*) AS count FROM entries r WHERE ${info.where} AND r.bank_active=1`,
        )
        .bind(today, today, info.value),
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
          'SELECT budget,debt_budget,opening_balance,manual_opening_balance,monthly_income,strategy,debt_mode FROM settings WHERE subject=?',
        )
        .bind(info.subject),
      this.db
        .prepare('SELECT category,amount FROM category_limits WHERE subject=? AND month=?')
        .bind(info.subject, month),
      this.db
        .prepare(
          `SELECT SUM(CASE WHEN active=1 THEN balance ELSE 0 END) AS amount, MIN(last_synced_at) AS updatedAt FROM bank_accounts WHERE ${info.subject.startsWith('user:') ? 'owner_id=?' : 'owner_id IN (SELECT user_id FROM members WHERE space_id=? AND share_personal=1)'} AND type='BANK' AND currency='BRL'`,
        )
        .bind(info.value),
      this.db
        .prepare(
          `SELECT r.*,u.name AS owner_name FROM wishes r JOIN users u ON u.id=r.owner_id WHERE ${info.where} AND r.bought_at IS NULL ORDER BY r.target_date,r.created_at`,
        )
        .bind(info.value),
    ])
    const entries = results[0].results as Entry[]
    const ledger = results[1].results[0] as { net: number; manualNet: number; count: number }
    const bills = results[2].results as Bill[]
    const cards = (results[3].results as (CreditCard & { bill_schedule?: string | null })[]).map(
      ({ bill_schedule, ...card }) => ({
        ...card,
        bills: bill_schedule ? (JSON.parse(bill_schedule) as CreditCard['bills']) : null,
      }),
    )
    const closing = cards.filter((card) => !card.bills && card.closing_day)
    if (closing.length) {
      const purchases = (
        await this.db
          .prepare(
            `SELECT card_id,date,amount FROM entries WHERE kind='expense' AND date>? AND card_id IN (${closing.map(() => '?').join(',')})`,
          )
          .bind(`${addMonths(today.slice(0, 7), -2)}-01`, ...closing.map((card) => card.id))
          .all<{ card_id: string; date: string; amount: number }>()
      ).results
      for (const card of closing)
        card.bills = manualCardBills(
          { debt: card.debt, due_day: card.due_day, closing_day: card.closing_day! },
          purchases.filter((row) => row.card_id === card.id),
          today,
        )
    }
    const settings = (results[4].results[0] as Settings | undefined) ?? defaultSettings

    const categoryLimits = results[5].results as CategoryLimit[]
    const bank = results[6].results[0] as { amount: number | null; updatedAt: string | null }
    const bankBalance =
      bank?.amount === null || !bank?.updatedAt
        ? null
        : { amount: bank.amount, updatedAt: bank.updatedAt }
    return {
      entries,
      hasEntries: ledger.count > 0,
      totals: { net: ledger.net, manualNet: ledger.manualNet },
      bills,
      cards,
      wishes: results[7].results as Wish[],
      settings,
      categoryLimits,
      bankBalance,
    }
  }
}
