import { type AuthorizedContext, json } from '../http'
import { HttpError } from '../errors'
import { amount, category, readBody, type Body } from '../validation'
import { scopeInfo } from '../scope'
import { owned } from '../resource'
import { merchantKey } from '../../shared/merchant'

/** A card is a display association; recording an expense does not pay its debt. Own personal cards are valid in the shared banca too. */
export async function entryCard(
  context: AuthorizedContext,
  body: Body,
  entry?: { space_id: unknown; owner_id: unknown },
): Promise<string | null> {
  if (body.card_id === undefined || body.card_id === null || body.card_id === '') return null
  if (typeof body.card_id !== 'string' || body.card_id.length > 64)
    throw new HttpError(400, 'Selecione um cartão válido.')
  const where = entry
    ? entry.space_id
      ? 'r.space_id=?'
      : 'r.owner_id=? AND r.space_id IS NULL'
    : context.info.ownWhere
  const subject = entry ? entry.space_id || entry.owner_id : context.info.value
  const card = await context.db
    .prepare(
      `SELECT r.id FROM cards r WHERE r.id=? AND ((${where}) OR (r.owner_id=? AND r.space_id IS NULL))`,
    )
    .bind(body.card_id, subject, context.user.id)
    .first()
  if (!card) throw new HttpError(400, 'O cartão não pertence a esta banca.')
  return body.card_id
}

export async function spendingRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { path, method, request, db, session, scope, info, month, user } = context
  if (path === '/api/category-limits' && method === 'PATCH') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    if (!Array.isArray(body.limits) || !body.limits.length || body.limits.length > 12)
      throw new HttpError(400, 'Informe os limites por categoria.')
    const seen = new Set<string>()
    const statements = body.limits.map((item: unknown) => {
      if (!item || typeof item !== 'object' || Array.isArray(item))
        throw new HttpError(400, 'Limite inválido.')
      const row = item as Body
      const cat = category(row)
      if (cat === 'Salário' || cat === 'Sem categoria' || seen.has(cat))
        throw new HttpError(400, 'Categoria de limite inválida ou repetida.')
      seen.add(cat)
      // Null clears a limit; zero is a real zero-spending limit.
      if (row.amount === null)
        return db
          .prepare('DELETE FROM category_limits WHERE subject=? AND month=? AND category=?')
          .bind(info.subject, month, cat)
      return db
        .prepare(
          'INSERT INTO category_limits(subject,month,category,amount) VALUES (?,?,?,?) ON CONFLICT(subject,month,category) DO UPDATE SET amount=excluded.amount',
        )
        .bind(info.subject, month, cat, amount(row, 'amount'))
    })
    await db.batch(statements)
    return json({ ok: true })
  }
  const oneOff = path.match(/^\/api\/entries\/([^/]+)\/one-off$/)
  if (oneOff && method === 'PATCH') {
    const entry = await owned(db, 'entries', oneOff[1], user.id)
    if (entry.kind !== 'expense')
      throw new HttpError(400, 'Só gastos podem ser marcados como pontuais.')
    const body = await readBody(request)
    await db
      .prepare('UPDATE entries SET one_off=? WHERE id=? AND owner_id=?')
      .bind(body.one_off ? 1 : 0, entry.id, user.id)
      .run()
    return json({ ok: true })
  }
  const match = path.match(/^\/api\/entries\/([^/]+)\/category$/)
  if (match && method === 'PATCH') {
    const entry = await owned(db, 'entries', match[1], user.id)
    const cat = category(await readBody(request))
    const payment = await db
      .prepare('SELECT id FROM card_payments WHERE entry_id=?')
      .bind(match[1])
      .first()
    if (payment && cat !== 'Dívidas')
      throw new HttpError(409, 'Pagamentos de cartão permanecem na categoria Dívidas.')
    const merchant = entry.bank_account_id ? merchantKey(String(entry.description)) : ''
    if (!merchant) {
      await db
        .prepare('UPDATE entries SET category=? WHERE id=? AND owner_id=?')
        .bind(cat, entry.id, user.id)
        .run()
      return json({ ok: true, updated: 1 })
    }
    // Bank entries remember the choice per merchant and apply it to the same merchant's entries.
    const siblings = (
      await db
        .prepare(
          'SELECT r.id,r.description FROM entries r WHERE r.owner_id=? AND r.bank_account_id IS NOT NULL AND r.kind=? AND NOT EXISTS(SELECT 1 FROM card_payments p WHERE p.entry_id=r.id)',
        )
        .bind(user.id, entry.kind)
        .all<{ id: string; description: string }>()
    ).results.filter((row) => merchantKey(row.description) === merchant)
    const ids = [...new Set([entry.id as string, ...siblings.map((row) => row.id)])]
    await db.batch([
      db
        .prepare(
          'INSERT INTO merchant_categories(owner_id,merchant,category) VALUES (?,?,?) ON CONFLICT(owner_id,merchant) DO UPDATE SET category=excluded.category',
        )
        .bind(user.id, merchant, cat),
      db
        .prepare(
          'UPDATE entries SET category=? WHERE owner_id=? AND id IN (SELECT value FROM json_each(?))',
        )
        .bind(cat, user.id, JSON.stringify(ids)),
    ])
    return json({ ok: true, updated: ids.length })
  }
}
