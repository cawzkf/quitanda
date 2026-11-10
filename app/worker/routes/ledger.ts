import { HttpError } from '../errors'
import { type AuthorizedContext, json, id } from '../http'
import { amount, category, date, readBody, text, type Body } from '../validation'
import { scopeInfo } from '../scope'
import { getSnapshot } from '../snapshot'
import { owned } from '../resource'
import { todayInManaus } from '../finance'
import { entryCard } from './spending'
import { importEntries } from '../importing'
import { existingImportIdentities, type ExistingImport } from '../../shared/importIdentity'
/** LIKE pattern escaped with '\'. SQLite ignores case only for ASCII, so accented capitals must match. */
function containsPattern(query: string) {
  return `%${query.replace(/[\\%_]/g, '\\$&')}%`
}
/** Validated wish columns, in INSERT/UPDATE order after the ownership columns. */
async function wishFields(
  context: AuthorizedContext,
  body: Body,
  wish?: { space_id: unknown; owner_id: unknown },
) {
  const installments = amount(body, 'installments', 1, 48)
  const link = typeof body.link === 'string' ? body.link.trim() : ''
  if (link && (link.length > 500 || !/^https?:\/\//i.test(link)))
    throw new HttpError(400, 'Use um link que comece com http:// ou https://.')
  const note = typeof body.note === 'string' ? body.note.trim() : ''
  if (note.length > 300) throw new HttpError(400, 'Use uma nota com até 300 caracteres.')
  return [
    text(body, 'name', 120),
    amount(body, 'price', 1),
    installments,
    installments > 1 ? amount(body, 'monthly_rate', 0, 10000) : 0,
    await entryCard(context, body, wish),
    date(body, 'target_date'),
    link,
    note,
    body.simulate === true ? 1 : 0,
  ] as const
}
/** Optional statement closing day; purchases after it go to the next bill. */
const closingDay = (body: Body) =>
  body.closing_day === null || body.closing_day === undefined || body.closing_day === ''
    ? null
    : amount(body, 'closing_day', 1, 31)

export async function ledgerRoutes(context: AuthorizedContext): Promise<Response | undefined> {
  const { request, db, path, method, url, user, session, scope, info, month, finance } = context
  if (path === '/api/state' && method === 'GET')
    return json(await getSnapshot(finance, session, scope, month))
  if (path === '/api/entries/search' && method === 'GET') {
    const query = (url.searchParams.get('q') ?? '').trim()
    if (query.length > 100) throw new HttpError(400, 'Use uma busca com até 100 caracteres.')
    if (!query) return json([])
    const pattern = containsPattern(query)
    const found = await db
      .prepare(
        `SELECT r.*,u.name AS owner_name FROM entries r JOIN users u ON u.id=r.owner_id WHERE ${info.where} AND r.bank_active=1 AND (r.description LIKE ? ESCAPE '\\' OR r.category LIKE ? ESCAPE '\\') ORDER BY r.date DESC,r.created_at DESC LIMIT 8`,
      )
      .bind(info.value, pattern, pattern)
      .all()
    return json(found.results)
  }
  if (path === '/api/import/identities' && method === 'GET') {
    const from = url.searchParams.get('from') ?? ''
    const to = url.searchParams.get('to') ?? ''
    if (![from, to].every((value) => /^\d{4}-\d{2}-\d{2}$/.test(value)) || from > to)
      throw new HttpError(400, 'Período inválido.')
    const existing = await db
      .prepare(
        `SELECT r.id,r.kind,r.description,r.amount,r.date,r.created_at,r.import_key,r.import_identity FROM entries r WHERE ${info.where} AND r.import_key IS NOT NULL AND r.date>=? AND r.date<=? ORDER BY r.created_at,r.id`,
      )
      .bind(info.value, from, to)
      .all<ExistingImport>()
    return json(existingImportIdentities(existing.results).map((row) => row.identity))
  }
  if (path === '/api/settings' && method === 'PATCH') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    const strategy = text(body, 'strategy', 20)
    if (!['avalanche', 'snowball'].includes(strategy))
      throw new HttpError(400, 'Estratégia inválida.')
    await db
      .prepare(
        `INSERT INTO settings(subject,budget,debt_budget,opening_balance,monthly_income,strategy,manual_opening_balance) VALUES (?,?,?,?,?,?,?) ON CONFLICT(subject) DO UPDATE SET budget=excluded.budget,debt_budget=excluded.debt_budget,opening_balance=excluded.opening_balance,monthly_income=excluded.monthly_income,strategy=excluded.strategy,manual_opening_balance=COALESCE(?,settings.manual_opening_balance)`,
      )
      .bind(
        info.subject,
        amount(body, 'budget'),
        amount(body, 'debt_budget'),
        amount(body, 'opening_balance', -100_000_000_000),
        amount(body, 'monthly_income'),
        strategy,
        body.manual_opening_balance === undefined
          ? 0
          : amount(body, 'manual_opening_balance', -100_000_000_000),
        body.manual_opening_balance === undefined
          ? null
          : amount(body, 'manual_opening_balance', -100_000_000_000),
      )
      .run()
    return json({ ok: true })
  }
  if (path === '/api/entries' && method === 'POST') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    const kind = text(body, 'kind', 10)
    if (!['income', 'expense'].includes(kind))
      throw new HttpError(400, 'Tipo de lançamento inválido.')
    const entryId = id()
    const cardId = await entryCard(context, body)
    await db
      .prepare(
        'INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date,card_id) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        entryId,
        user.id,
        info.spaceId,
        kind,
        text(body, 'description'),
        category(body),
        amount(body, 'amount', 1),
        date(body, 'date'),
        cardId,
      )
      .run()
    return json({ id: entryId }, 201)
  }
  const entryMatch = path.match(/^\/api\/entries\/([^/]+)$/)
  if (entryMatch && method === 'PATCH') {
    const entry = await owned(db, 'entries', entryMatch[1], user.id)
    if (entry.bank_account_id)
      throw new HttpError(
        409,
        'Este lançamento é atualizado pelo banco. Você pode alterar sua categoria na lista de gastos.',
      )
    const linked = await db
      .prepare(
        'SELECT id FROM card_payments WHERE entry_id=? UNION ALL SELECT id FROM bills WHERE paid_entry_id=?',
      )
      .bind(entryMatch[1], entryMatch[1])
      .first()
    if (linked)
      throw new HttpError(
        409,
        'Esse lançamento é um pagamento de conta ou cartão. O valor não pode ser alterado por aqui.',
      )
    const body = await readBody(request)
    const kind = text(body, 'kind', 10)
    if (!['income', 'expense'].includes(kind))
      throw new HttpError(400, 'Tipo de lançamento inválido.')
    await db
      .prepare(
        'UPDATE entries SET kind=?,description=?,category=?,amount=?,date=?,card_id=? WHERE id=? AND owner_id=?',
      )
      .bind(
        kind,
        text(body, 'description'),
        category(body),
        amount(body, 'amount', 1),
        date(body, 'date'),
        await entryCard(context, body, { space_id: entry.space_id, owner_id: entry.owner_id }),
        entryMatch[1],
        user.id,
      )
      .run()
    return json({ ok: true })
  }
  if (entryMatch && method === 'DELETE') {
    const entry = await owned(db, 'entries', entryMatch[1], user.id)
    if (entry.bank_account_id)
      throw new HttpError(
        409,
        'Este lançamento é atualizado pelo banco e não pode ser excluído manualmente.',
      )
    const payment = await db
      .prepare('SELECT id FROM card_payments WHERE entry_id=?')
      .bind(entryMatch[1])
      .first()
    if (payment)
      throw new HttpError(
        409,
        'Esse lançamento registra pagamento de cartão e não pode ser excluído por aqui.',
      )
    await db
      .prepare('DELETE FROM entries WHERE id=? AND owner_id=?')
      .bind(entryMatch[1], user.id)
      .run()
    return json({ ok: true })
  }
  const shareMatch = path.match(/^\/api\/entries\/([^/]+)\/share$/)
  if (shareMatch && method === 'POST') {
    const space = session.space
    if (!space) throw new HttpError(409, 'Crie ou entre em uma banca compartilhada primeiro.')
    const entry = await owned(db, 'entries', shareMatch[1], user.id)
    if (entry.space_id) throw new HttpError(409, 'Este lançamento já está na Nossa banca.')
    const copy = await db
      .prepare(
        'SELECT id FROM entries WHERE owner_id=? AND space_id=? AND kind=? AND description=? AND amount=? AND date=?',
      )
      .bind(user.id, space.id, entry.kind, entry.description, entry.amount, entry.date)
      .first()
    if (copy) throw new HttpError(409, 'Este lançamento já foi lançado na Nossa banca.')
    const entryId = id()
    await db
      .prepare(
        'INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date,installment) VALUES (?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        entryId,
        user.id,
        space.id,
        entry.kind,
        entry.description,
        entry.category,
        entry.amount,
        entry.date,
        entry.installment ?? null,
      )
      .run()
    return json({ id: entryId }, 201)
  }
  if (path === '/api/import' && method === 'POST') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    return json(await importEntries(context, body.entries), 201)
  }
  if (path === '/api/bills' && method === 'POST') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    const billId = id()
    await db
      .prepare(
        'INSERT INTO bills(id,owner_id,space_id,description,category,amount,due_date) VALUES (?,?,?,?,?,?,?)',
      )
      .bind(
        billId,
        user.id,
        info.spaceId,
        text(body, 'description'),
        category(body),
        amount(body, 'amount', 1),
        date(body, 'due_date'),
      )
      .run()
    return json({ id: billId }, 201)
  }
  const billMatch = path.match(/^\/api\/bills\/([^/]+)(\/pay)?$/)
  if (billMatch) {
    const bill = await owned(db, 'bills', billMatch[1], user.id)
    if (method === 'PATCH' && !billMatch[2]) {
      if (bill.paid_entry_id) throw new HttpError(409, 'Não é possível alterar uma conta já paga.')
      const body = await readBody(request)
      const result = await db
        .prepare(
          'UPDATE bills SET description=?,category=?,amount=?,due_date=? WHERE id=? AND owner_id=? AND paid_entry_id IS NULL',
        )
        .bind(
          text(body, 'description'),
          category(body),
          amount(body, 'amount', 1),
          date(body, 'due_date'),
          billMatch[1],
          user.id,
        )
        .run()
      if (!result.meta.changes) throw new HttpError(409, 'Essa conta já foi paga.')
      return json({ ok: true })
    }
    if (method === 'DELETE' && !billMatch[2]) {
      await db
        .prepare('DELETE FROM bills WHERE id=? AND owner_id=?')
        .bind(billMatch[1], user.id)
        .run()
      return json({ ok: true })
    }
    if (method === 'POST' && billMatch[2]) {
      if (bill.paid_entry_id) throw new HttpError(409, 'Essa conta já foi paga.')
      const entryId = id()
      const result = await db.batch([
        db
          .prepare(
            "INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) SELECT ?,owner_id,space_id,'expense',description,category,amount,? FROM bills WHERE id=? AND owner_id=? AND paid_entry_id IS NULL",
          )
          .bind(entryId, todayInManaus(), bill.id, user.id),
        db
          .prepare(
            'UPDATE bills SET paid_entry_id=? WHERE id=? AND owner_id=? AND paid_entry_id IS NULL AND EXISTS(SELECT 1 FROM entries WHERE id=?)',
          )
          .bind(entryId, bill.id, user.id, entryId),
      ])
      if (!result[0].meta.changes) throw new HttpError(409, 'Essa conta já foi paga.')
      return json({ ok: true })
    }
  }
  if (path === '/api/wishes' && method === 'POST') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    const wishId = id()
    await db
      .prepare(
        'INSERT INTO wishes(id,owner_id,space_id,name,price,installments,monthly_rate,card_id,target_date,link,note,simulate) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(wishId, user.id, info.spaceId, ...(await wishFields(context, body)))
      .run()
    return json({ id: wishId }, 201)
  }
  const wishMatch = path.match(/^\/api\/wishes\/([^/]+)(\/bought)?$/)
  if (wishMatch) {
    const wish = await owned(db, 'wishes', wishMatch[1], user.id)
    if (method === 'PATCH' && !wishMatch[2]) {
      const body = await readBody(request)
      await db
        .prepare(
          'UPDATE wishes SET name=?,price=?,installments=?,monthly_rate=?,card_id=?,target_date=?,link=?,note=?,simulate=? WHERE id=? AND owner_id=?',
        )
        .bind(
          ...(await wishFields(context, body, {
            space_id: wish.space_id,
            owner_id: wish.owner_id,
          })),
          wish.id,
          user.id,
        )
        .run()
      return json({ ok: true })
    }
    if (method === 'DELETE' && !wishMatch[2]) {
      await db.prepare('DELETE FROM wishes WHERE id=? AND owner_id=?').bind(wish.id, user.id).run()
      return json({ ok: true })
    }
    if (method === 'POST' && wishMatch[2]) {
      await db
        .prepare('UPDATE wishes SET bought_at=? WHERE id=? AND owner_id=? AND bought_at IS NULL')
        .bind(todayInManaus(), wish.id, user.id)
        .run()
      return json({ ok: true })
    }
  }
  if (path === '/api/cards' && method === 'POST') {
    scopeInfo(session, scope, true)
    const body = await readBody(request)
    const lastFour = typeof body.last_four === 'string' ? body.last_four.trim() : ''
    if (lastFour && !/^\d{4}$/.test(lastFour))
      throw new HttpError(400, 'Informe somente os quatro últimos dígitos.')
    const color = text(body, 'color', 7)
    if (!/^#[a-f0-9]{6}$/i.test(color)) throw new HttpError(400, 'Cor inválida.')
    const debt = amount(body, 'debt')
    await db
      .prepare(
        'INSERT INTO cards(id,owner_id,space_id,name,last_four,credit_limit,debt,initial_debt,monthly_rate,due_day,closing_day,color) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)',
      )
      .bind(
        id(),
        user.id,
        info.spaceId,
        text(body, 'name', 80),
        lastFour,
        amount(body, 'credit_limit'),
        debt,
        debt,
        amount(body, 'monthly_rate', 0, 10000),
        amount(body, 'due_day', 1, 31),
        closingDay(body),
        color,
      )
      .run()
    return json({ ok: true }, 201)
  }
  const cardMatch = path.match(/^\/api\/cards\/([^/]+)(\/pay)?$/)
  if (cardMatch) {
    const card = await owned(db, 'cards', cardMatch[1], user.id)
    if (method === 'PATCH' && !cardMatch[2]) {
      const body = await readBody(request)
      const lastFour = typeof body.last_four === 'string' ? body.last_four.trim() : ''
      const color = text(body, 'color', 7)
      if (lastFour && !/^\d{4}$/.test(lastFour))
        throw new HttpError(400, 'Informe somente os quatro últimos dígitos.')
      if (!/^#[a-f0-9]{6}$/i.test(color)) throw new HttpError(400, 'Cor inválida.')
      const debt = amount(body, 'debt')
      // Editing metadata cannot silently reverse a payment made after this form was opened.
      const previousDebt = amount(body, 'previous_debt')
      const result = await db
        .prepare(
          'UPDATE cards SET name=?,last_four=?,credit_limit=?,debt=?,initial_debt=MAX(initial_debt,?),monthly_rate=?,due_day=?,closing_day=?,color=? WHERE id=? AND owner_id=? AND debt=?',
        )
        .bind(
          text(body, 'name', 80),
          lastFour,
          amount(body, 'credit_limit'),
          debt,
          debt,
          amount(body, 'monthly_rate', 0, 10000),
          amount(body, 'due_day', 1, 31),
          closingDay(body),
          color,
          card.id,
          user.id,
          previousDebt,
        )
        .run()
      if (!result.meta.changes)
        throw new HttpError(
          409,
          'O saldo do cartão mudou. Feche o formulário e abra novamente para atualizar.',
        )
      return json({ ok: true })
    }
    if (method === 'DELETE' && !cardMatch[2]) {
      await db
        .prepare('DELETE FROM cards WHERE id=? AND owner_id=?')
        .bind(cardMatch[1], user.id)
        .run()
      return json({ ok: true })
    }
    if (method === 'POST' && cardMatch[2]) {
      const body = await readBody(request)
      const requestKey = text(body, 'request_key', 36, 36)
      if (!/^[a-f0-9-]{36}$/.test(requestKey))
        throw new HttpError(
          400,
          'Identificador de pagamento inválido. Abra o formulário novamente.',
        )
      const value = amount(body, 'amount', 1)
      const existing = await db
        .prepare('SELECT amount FROM card_payments WHERE card_id=? AND request_key=?')
        .bind(card.id, requestKey)
        .first<{ amount: number }>()
      if (existing) {
        if (existing.amount !== value)
          throw new HttpError(409, 'Esse pagamento já foi registrado com outro valor.')
        return json({ ok: true, replayed: true })
      }
      if (value > Number(card.debt))
        throw new HttpError(400, 'O pagamento não pode ultrapassar o saldo devedor registrado.')
      const entryId = id()
      // A failed CHECK in the last statement rolls back the complete D1 batch.
      try {
        await db.batch([
          db
            .prepare(
              "INSERT INTO entries(id,owner_id,space_id,kind,description,category,amount,date) VALUES (?,?,?,'expense',?,'Dívidas',?,?)",
            )
            .bind(
              entryId,
              user.id,
              card.space_id,
              `Pagamento ${card.name}`,
              value,
              todayInManaus(),
            ),
          db
            .prepare(
              'INSERT INTO card_payments(id,card_id,entry_id,amount,request_key) VALUES (?,?,?,?,?)',
            )
            .bind(id(), card.id, entryId, value, requestKey),
          db
            .prepare('UPDATE cards SET debt=debt-? WHERE id=? AND owner_id=?')
            .bind(value, card.id, user.id),
        ])
      } catch (error) {
        const recorded = await db
          .prepare('SELECT amount FROM card_payments WHERE card_id=? AND request_key=?')
          .bind(card.id, requestKey)
          .first<{ amount: number }>()
        if (recorded?.amount === value) return json({ ok: true, replayed: true })
        if (recorded) throw new HttpError(409, 'Esse pagamento já foi registrado com outro valor.')
        const current = await db
          .prepare('SELECT debt FROM cards WHERE id=? AND owner_id=?')
          .bind(card.id, user.id)
          .first<{ debt: number }>()
        if (!current || current.debt < value)
          throw new HttpError(
            409,
            'O saldo devedor mudou. Atualize a tela antes de registrar o pagamento.',
          )
        throw error
      }
      return json({ ok: true })
    }
  }
  if (path === '/api/export' && method === 'GET')
    return json(await getSnapshot(finance, session, scope, month))
}
