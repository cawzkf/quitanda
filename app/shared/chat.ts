import type { Snapshot } from './types'
import { laterInstallment, ownMoney } from './finance.ts'
import { plannedDebt, plannedSpending, projectBalances } from './projection.ts'

const months = [
  'janeiro',
  'fevereiro',
  'marco',
  'abril',
  'maio',
  'junho',
  'julho',
  'agosto',
  'setembro',
  'outubro',
  'novembro',
  'dezembro',
]
const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
const money = (value: number) =>
  (value / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
const monthLabel = (value: string) =>
  new Intl.DateTimeFormat('pt-BR', { month: 'long', year: 'numeric', timeZone: 'UTC' }).format(
    new Date(`${value}-01T12:00:00Z`),
  )
const dayLabel = (value: string) => value.split('-').reverse().join('/')

/** Resolve a supported month reference before the authorized repository is queried. */
export function chatMonth(content: string, selected: string, today: string): string {
  const query = normalize(content)
  const explicit = query.match(/\b(19\d{2}|20\d{2}|21\d{2}|2200)-(0[1-9]|1[0-2])\b/)
  if (explicit) return explicit[0]
  const named = query.match(
    new RegExp(`\\b(${months.join('|')})(?:\\s+(?:de\\s+)?(19\\d{2}|20\\d{2}|21\\d{2}|2200))?\\b`),
  )
  if (named)
    return `${named[2] ?? selected.slice(0, 4)}-${String(months.indexOf(named[1]) + 1).padStart(2, '0')}`
  const offset = /\bmes (?:passado|anterior)\b/.test(query)
    ? -1
    : /\bproximo mes\b/.test(query)
      ? 1
      : /\b(?:este|nesse|neste|esse) mes\b/.test(query)
        ? 0
        : null
  if (offset === null) return selected
  const date = new Date(`${today.slice(0, 7)}-01T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  const resolved = date.toISOString().slice(0, 7)
  return resolved >= '1900-01' && resolved <= '2200-12' ? resolved : selected
}

/** Read-only rules: all numbers come from the supplied, authorized snapshot. */
export function answerChat(content: string, data: Snapshot): string {
  const query = normalize(content)
  const period = monthLabel(data.month)
  const scope = data.scope === 'nossa' ? 'Nossa banca' : 'Minha banca'
  const prefix = `${scope} · ${period}. `
  const current = data.entries.filter(
    (entry) => entry.date.startsWith(data.month) && entry.date <= data.today,
  )
  const spending = current.filter(
    (entry) => entry.kind === 'expense' && !laterInstallment(entry.installment) && !ownMoney(entry),
  )
  const pending = data.bills
    .filter((bill) => !bill.paid_entry_id && bill.due_date.slice(0, 7) <= data.month)
    .sort((a, b) => a.due_date.localeCompare(b.due_date) || a.id.localeCompare(b.id))
  if (
    /\b(?:pague|pagar agora|transfira|transferir|exclua|apague|altere|edite|cadastre|registre|investir)\b/.test(
      query,
    )
  ) {
    return (
      prefix +
      'A conversa apenas consulta seus registros. Para cadastrar, editar ou marcar uma conta como paga, use a tela correspondente. Pagamentos e transferências são feitos no seu banco.'
    )
  }
  if (
    /\b(?:dia|diario|diaria)\b/.test(query) &&
    /\b(?:gastar|gasto|limite|quanto|posso)\b/.test(query)
  ) {
    if (data.month < data.today.slice(0, 7))
      return (
        prefix +
        'Esse mês já terminou. O limite diário atual está na visão geral do mês atual; posso consultar os gastos históricos deste período.'
      )
    if (data.month > data.today.slice(0, 7))
      return (
        prefix +
        'Esse mês ainda não começou. A projeção é uma estimativa; consulte o mês atual para saber o limite diário com o saldo disponível hoje.'
      )
    const { balance, reserved, available, spent, dailyAllowance, daysRemaining } = data.summary
    const debtReserve = Math.max(0, balance - reserved - available)
    const budgetLeft = data.settings.budget > 0 ? data.settings.budget - spent : null
    const reason = dailyAllowance
      ? ''
      : budgetLeft !== null && budgetLeft <= 0 && budgetLeft <= available
        ? ' Zerou porque o orçamento do mês já foi usado.'
        : balance <= 0
          ? ' Zerou porque o saldo registrado está zerado ou negativo.'
          : ` Zerou porque o saldo de ${money(balance)} fica comprometido com ${reserved ? `contas em aberto (${money(reserved)})` : ''}${reserved && debtReserve ? ' e ' : ''}${debtReserve ? `a reserva para dívidas (${money(debtReserve)})` : ''}.`
    return (
      prefix +
      `O limite diário estimado é ${money(dailyAllowance)}, para ${daysRemaining} dia(s), incluindo hoje.${reason}\n` +
      `• Saldo registrado: ${money(balance)}\n` +
      `• Contas em aberto: ${money(reserved)}\n` +
      `• Reserva para dívidas: ${money(debtReserve)}\n` +
      (budgetLeft !== null ? `• Orçamento restante: ${money(budgetLeft)}\n` : '') +
      'Receitas previstas ainda não recebidas não entram nesse limite.'
    )
  }
  if (
    /\b(?:quanto|ainda|resta|restante|disponivel|sobrou)\b/.test(query) &&
    /\b(?:gastar|orcamento|gasto|gastos)\b/.test(query)
  ) {
    const remaining = data.settings.budget - data.summary.spent
    return (
      prefix +
      (data.settings.budget > 0
        ? `${remaining >= 0 ? `Restam ${money(remaining)} no orçamento` : `O orçamento foi ultrapassado em ${money(-remaining)}`}, sem contar pagamentos de dívidas.\n` +
          `• Orçamento total: ${money(data.settings.budget)}\n` +
          `• Gasto até agora: ${money(data.summary.spent)}\n` +
          `• Orçamento restante: ${money(remaining)}\n`
        : 'Não há orçamento mensal definido.\n') +
      `• Saldo após reservas: ${money(data.summary.available)}\n` +
      'Orçamento restante não garante dinheiro disponível para gastar.'
    )
  }
  const categoryAliases: [string, string][] = [
    ['mercado', 'Mercado'],
    ['moradia|casa|aluguel', 'Moradia'],
    ['transporte|uber', 'Transporte'],
    ['restaurantes?|restaurante|comida', 'Restaurantes'],
    ['saude', 'Saúde'],
    ['estetica|beleza|salao', 'Estética'],
    ['lazer', 'Lazer'],
    ['educacao', 'Educação'],
    ['assinaturas?', 'Assinaturas'],
    ['dividas?', 'Dívidas'],
    ['sem categoria', 'Sem categoria'],
    ['outros', 'Outros'],
  ]
  const category = categoryAliases.find(([pattern]) =>
    new RegExp(`\\b(?:${pattern})\\b`).test(query),
  )?.[1]
  const expenseQuestion =
    /\b(?:gasto|gastos|gastei|gastamos|gastando|despesa|despesas|categoria|categorias)\b/.test(
      query,
    )
  if (expenseQuestion) {
    if (category) {
      const entries = spending.filter((entry) => entry.category === category)
      const total = entries.reduce((sum, entry) => sum + entry.amount, 0)
      const limit = data.categoryLimits.find((limit) => limit.category === category)
      return (
        prefix +
        `${category}: ${money(total)} em ${entries.length} lançamento(s) registrado(s) até ${dayLabel(data.today)}.` +
        (limit
          ? ` Limite da categoria: ${money(limit.amount)}; ${total > limit.amount ? `ultrapassado em ${money(total - limit.amount)}` : `restam ${money(limit.amount - total)}`}.`
          : ' Não há limite definido para essa categoria neste mês.')
      )
    }
    const debtPaid = spending
      .filter((entry) => entry.category === 'Dívidas')
      .reduce((sum, entry) => sum + entry.amount, 0)
    return (
      prefix +
      `Os gastos registrados somam ${money(data.summary.spent)}, sem pagamentos de dívidas (${money(debtPaid)}). ` +
      (data.summary.categories.length
        ? `Por categoria: ${data.summary.categories
            .slice(0, 5)
            .map((item) => `${item.name}: ${money(item.amount)}`)
            .join('; ')}.`
        : 'Ainda não há gastos por categoria neste período.')
    )
  }
  if (
    /\b(?:receita|receitas|renda|salario|bolsa|recebi|recebido|recebimentos|ajuda)\b/.test(query) &&
    !/\b(?:projecao|previsao|futuro)\b/.test(query)
  ) {
    return (
      prefix +
      `As receitas registradas e recebidas no período somam ${money(data.summary.income)}. A receita mensal prevista nas configurações é ${money(data.settings.monthly_income)}; ela serve para projeções e não aumenta o saldo antes do recebimento. Registre os recebimentos reais, sem duplicar transferências entre contas.`
    )
  }
  if (/\b(?:projecao|previsao|futuro|futura|prever|meses)\b/.test(query)) {
    const next = projectBalances(data)[1]
    const outflow = plannedSpending(data) + plannedDebt(data, 1)
    return (
      prefix +
      `Na projeção de ${monthLabel(next.month)}, a receita prevista é ${money(data.settings.monthly_income)}, as saídas previstas são ${money(outflow)} e o saldo estimado é ${money(next.balance)}. ` +
      'A projeção usa a receita mensal configurada, o orçamento ou ritmo de gastos e a reserva do plano. Valores e datas futuras podem mudar; esse saldo não está disponível hoje.'
    )
  }
  if (
    /\b(?:divida|dividas|cartao|cartoes|quitacao|quitar|juros|plano|avalanche|bola de neve)\b/.test(
      query,
    )
  ) {
    if (!data.plan.totalDebt)
      return (
        prefix +
        'Não há dívidas de cartão registradas nesta banca. Cadastre o saldo devedor e a taxa mensal reais para montar a simulação.'
      )
    if (!data.plan.feasible)
      return (
        prefix +
        `O saldo devedor registrado é ${money(data.plan.totalDebt)}. Com a reserva atual de ${money(data.settings.debt_budget)} por mês, a dívida não foi quitada em até 360 meses na simulação. Revise a reserva e as taxas cadastradas na tela do plano.`
      )
    return (
      prefix +
      `O saldo devedor registrado é ${money(data.plan.totalDebt)}. Pela estratégia ${data.settings.strategy === 'snowball' ? 'bola de neve (menor dívida primeiro)' : 'avalanche (maior taxa primeiro)'}, a ordem começa por ${data.plan.order[0]?.name ?? 'nenhum cartão'}. Com ${money(data.settings.debt_budget)} por mês, a quitação estimada é em ${data.plan.payoffDate ? monthLabel(data.plan.payoffDate) : 'data não disponível'}, com ${money(data.plan.totalInterest)} de juros estimados. A simulação considera taxas fixas, sem novas compras, multas ou tarifas. Confira as condições reais com seu banco.`
    )
  }
  if (
    /\b(?:contas|vencimento|vencimentos|vencer|vencidas|atrasadas|pagar|compromissos|boletos)\b/.test(
      query,
    )
  ) {
    if (!pending.length)
      return (
        prefix +
        'Não há contas em aberto com vencimento até o fim desse mês. Contas já pagas não entram nessa lista.'
      )
    const overdue = pending.filter((bill) => bill.due_date < data.today).length
    return (
      prefix +
      `Há ${pending.length} conta(s) em aberto até o fim do mês, somando ${money(pending.reduce((sum, bill) => sum + bill.amount, 0))}; ${overdue} vencida(s). Próximas por vencimento: ${pending
        .slice(0, 3)
        .map((bill) => `${bill.description}, ${money(bill.amount)}, em ${dayLabel(bill.due_date)}`)
        .join('; ')}. Marque como paga somente depois de efetuar o pagamento no seu banco.`
    )
  }
  if (/\b(?:saldo|dinheiro|disponivel|reserva|reservas)\b/.test(query)) {
    return (
      prefix +
      `O saldo registrado até ${dayLabel(data.today)} é ${money(data.summary.balance)}. Há ${money(data.summary.reserved)} em contas em aberto até o fim do mês. Após essas contas e a reserva restante do plano, o saldo é ${money(data.summary.available)}. A receita prevista ainda não recebida não é somada ao saldo.`
    )
  }
  return (
    prefix +
    'Posso consultar saldo, limite diário, orçamento restante, gastos por categoria, receitas recebidas, contas a vencer e simulação de quitação. Exemplos: “Quanto gastei em Mercado em setembro de 2026?” e “Quais contas estão vencidas?”. As respostas usam os registros dessa banca; a conversa não altera dados nem movimenta dinheiro.'
  )
}
