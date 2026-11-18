import { INTERNAL_MOVE } from '../../shared/finance.ts'

/**
 * Pairs the account credit of a "Pix no crédito" with the transfer it paid for, same day and
 * amount, so neither counts: the real cost arrives as card installments.
 */
export const creditPixSql = (ownerFilter: string) => `UPDATE entries SET category='${INTERNAL_MOVE}'
  WHERE category!='${INTERNAL_MOVE}' AND bank_account_id IS NOT NULL AND card_id IS NULL AND ${ownerFilter}
  AND (
    (kind='income' AND description LIKE 'Valor adicionado na conta por cart%' AND EXISTS(
      SELECT 1 FROM entries t WHERE t.owner_id=entries.owner_id AND t.kind='expense' AND t.card_id IS NULL
        AND t.bank_account_id IS NOT NULL AND t.date=entries.date AND t.amount=entries.amount))
    OR (kind='expense' AND EXISTS(
      SELECT 1 FROM entries c WHERE c.owner_id=entries.owner_id AND c.kind='income' AND c.card_id IS NULL
        AND c.bank_account_id IS NOT NULL AND c.description LIKE 'Valor adicionado na conta por cart%'
        AND c.date=entries.date AND c.amount=entries.amount))
  )`
