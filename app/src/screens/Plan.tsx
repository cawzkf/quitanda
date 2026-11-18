import { useState } from 'react'
import { Link } from 'react-router'
import { Check, ChevronRight, Circle } from 'lucide-react'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { money, monthLabel, dateLabel } from '../lib/money'
import {
  debtPayments,
  debtPlan,
  followsBills,
  monthDebtItems,
  pendingDebts,
} from '../../shared/finance'
import { CardPayment } from '../components/FinancialForms'
import { PlanBudgetPanel } from '../components/PlanBudgetPanel'
import type { CreditCard, DebtMode } from '../../shared/types'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Modal } from '../components/ui/Modal'

export default function Plan() {
  const { data, session, mutate, notify } = useApp()
  const [budget, setBudget] = useState(false)
  const [strategyOpen, setStrategyOpen] = useState(false)
  const [payment, setPayment] = useState<{ card: CreditCard; amount: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const plan = data!.plan
  const options = (['avalanche', 'snowball'] as const).map((strategy) => ({
    strategy,
    plan: debtPlan(data!.cards, { ...data!.settings, strategy }, data!.month),
  }))
  const bills = followsBills(data!.settings)
  const modes = (['bills', 'early'] as const).map((mode) => ({
    mode,
    plan: debtPlan(data!.cards, { ...data!.settings, debt_mode: mode }, data!.month),
  }))
  const changeMode = async (debt_mode: DebtMode) => {
    setBusy(true)
    try {
      await mutate('/settings', 'PATCH', { ...data!.settings, debt_mode })
      notify('Forma de pagamento atualizada.')
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const change = async (strategy: 'avalanche' | 'snowball') => {
    setBusy(true)
    try {
      await mutate('/settings', 'PATCH', { ...data!.settings, strategy })
      notify('Estratégia atualizada.')
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const timeline = [data!.month, ...plan.months.map((month) => month.month)]
  const milestones = [
    ...plan.order.reduce((groups, card) => {
      const index = plan.months.findIndex((month) => month.balances[card.id] === 0)
      if (index >= 0) groups.set(index, [...(groups.get(index) ?? []), card.name])
      return groups
    }, new Map<number, string[]>()),
  ].sort(([a], [b]) => a - b)
  const payments = debtPayments(data!.entries).filter((entry) => entry.date.startsWith(data!.month))
  const paid = payments.reduce((sum, entry) => sum + entry.amount, 0)
  const dueItems = monthDebtItems(data!.cards, data!.settings, data!.month)
  const monthTarget = bills
    ? dueItems.reduce((sum, item) => sum + item.amount, 0)
    : data!.settings.debt_budget
  const pending = pendingDebts(dueItems, paid).map(({ id, amount }) => ({
    card: data!.cards.find((card) => card.id === id)!,
    amount,
  }))
  const overReserve = bills
    ? plan.months.find((row) => (row.committed ?? 0) > data!.settings.debt_budget)
    : undefined
  const month = new Date(`${data!.month}-15T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    timeZone: 'UTC',
  })
  const strategyChoices = (
    <>
      <h2>Como pagar</h2>
      <p>Muda quanto sai da conta em cada mês.</p>
      <div role="group" aria-label="Forma de pagamento das dívidas">
        {modes.map((option) => (
          <button
            key={option.mode}
            aria-pressed={bills === (option.mode === 'bills')}
            disabled={busy}
            onClick={() => void changeMode(option.mode)}
          >
            <span className="prototype-radio" />
            <span>
              <strong>
                {option.mode === 'bills' ? 'Seguir as faturas' : 'Antecipar com a reserva'}
              </strong>
              <small>
                {option.plan.payoffDate ? monthLabel(option.plan.payoffDate) : 'Revise o orçamento'}
                ,{' '}
                {option.mode === 'bills'
                  ? 'paga o que vence em cada mês'
                  : `${money(data!.settings.debt_budget)} por mês`}
              </small>
            </span>
          </button>
        ))}
      </div>
      {!bills && (
        <p>
          Confirme no banco se dá para antecipar as parcelas. A simulação não considera descontos.
        </p>
      )}
      <h2>Em que ordem pagar</h2>
      <p>
        {bills
          ? 'Vale para o que a reserva paga além das faturas.'
          : 'Muda só a ordem dos cartões. O valor por mês é o mesmo.'}
      </p>
      <div role="group" aria-label="Estratégia de quitação">
        {options.map((option) => (
          <button
            key={option.strategy}
            aria-pressed={data!.settings.strategy === option.strategy}
            disabled={busy}
            onClick={() => void change(option.strategy)}
          >
            <span className="prototype-radio" />
            <span>
              <strong>
                {option.strategy === 'avalanche' ? 'Maior juro primeiro' : 'Menor dívida primeiro'}
              </strong>
              <small>
                {option.plan.payoffDate ? monthLabel(option.plan.payoffDate) : 'Revise o orçamento'}
                , {money(option.plan.totalInterest)} de juros
              </small>
            </span>
          </button>
        ))}
      </div>
      <p>As taxas são as que você cadastrou. Confira as condições da fatura antes de pagar.</p>
      <details>
        <summary>Ver simulação mês a mês</summary>
        <ol>
          {plan.months.map((row) => (
            <li key={row.month}>
              {monthLabel(row.month)}: {money(row.remaining)} restantes
            </li>
          ))}
        </ol>
      </details>
    </>
  )
  return (
    <>
      <PageHeader
        title="Plano de quitação"
        subtitle={
          bills
            ? 'Seguindo as faturas já comprometidas'
            : `${money(data!.settings.debt_budget)} por mês para os cartões`
        }
        actions={
          <Button onPress={() => setBudget(true)}>
            <span className="plan-adjust-desktop">Ajustar orçamento</span>
            <span className="plan-adjust-mobile">Ajustar</span>
          </Button>
        }
      />
      {!data!.cards.length ? (
        <section className="prototype-panel prototype-empty">
          <Empty
            title="Vamos traçar seu caminho até zerar"
            action={
              <Link className="text-link" to="/cartoes">
                Adicionar um cartão →
              </Link>
            }
          >
            Cadastre seus cartões e saldos devedores para montar seu plano.
          </Empty>
        </section>
      ) : (
        <>
          {data!.scope === 'nossa' && data!.cards.some((card) => !card.space_id) && (
            <p className="scope-note plan-scope-note">
              Os cartões pessoais compartilhados entram aqui com a reserva da Nossa banca (
              {money(data!.settings.debt_budget)} por mês). Na Minha banca, cada um segue a própria
              reserva, por isso as datas podem ser diferentes.
            </p>
          )}
          <section className="prototype-panel plan-destination">
            <div className="plan-destination-top">
              <div>
                <p>
                  {plan.totalDebt
                    ? `${data!.scope === 'nossa' ? 'Vocês ficam livres' : 'Você fica livre'} das dívidas em`
                    : 'Seus cartões estão quitados'}
                </p>
                <div className="plan-destination-date">
                  <strong>
                    {plan.payoffDate
                      ? monthLabel(plan.payoffDate)
                      : plan.totalDebt
                        ? 'Ajuste o orçamento'
                        : 'Tudo em dia'}
                  </strong>
                  {plan.payoffDate && plan.months.length > 0 && (
                    <span>
                      {plan.months.length === 1
                        ? 'falta 1 mês'
                        : `faltam ${plan.months.length} meses`}
                      <span className="plan-mobile-interest">
                        , {money(plan.totalInterest)} de juros
                      </span>
                    </span>
                  )}
                </div>
              </div>
              <dl>
                <div>
                  <dt>Falta pagar</dt>
                  <dd>{money(plan.totalDebt)}</dd>
                </div>
                <div>
                  <dt>Juros no caminho</dt>
                  <dd>{money(plan.totalInterest)}</dd>
                </div>
              </dl>
            </div>
            <div className="plan-timeline">
              <div className="plan-timeline-track">
                <span style={{ width: `${Math.max(3, plan.paidRatio * 100)}%` }} />
              </div>
              <div className="plan-timeline-months">
                {timeline
                  .filter(
                    (_, index) =>
                      timeline.length <= 13 ||
                      index % Math.ceil(timeline.length / 12) === 0 ||
                      index === timeline.length - 1,
                  )
                  .map((month, index) => (
                    <span key={month} className={index === 0 ? 'current' : ''}>
                      {new Date(`${month}-15T12:00:00Z`)
                        .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
                        .replace('.', '')}
                    </span>
                  ))}
              </div>
              {milestones.map(([index, names], position) => {
                const percent = ((index + 1) / Math.max(1, plan.months.length)) * 100
                const previous = position
                  ? ((milestones[position - 1][0] + 1) / Math.max(1, plan.months.length)) * 100
                  : 0
                const next =
                  position < milestones.length - 1
                    ? ((milestones[position + 1][0] + 1) / Math.max(1, plan.months.length)) * 100
                    : 100
                const width = Math.min(
                  32,
                  Math.max(10, Math.min(percent - previous, next - percent || 100)),
                )
                return (
                  <div
                    className={`plan-milestone ${percent >= 95 ? 'last' : ''}`}
                    key={index}
                    style={{ left: `${percent}%`, width: `${width}%` }}
                  >
                    <i />
                    <span title={`${names.join(' e ')} quitado${names.length > 1 ? 's' : ''}`}>
                      {names.map((name) => (
                        <b key={name}>
                          {name}
                          <em> zerado</em>
                        </b>
                      ))}
                    </span>
                  </div>
                )
              })}
            </div>
          </section>
          {!plan.feasible && (
            <p className="warning-banner">
              A reserva atual não quita a dívida em até 360 meses. Ajuste o orçamento ou as taxas
              cadastradas.
            </p>
          )}
          {overReserve && (
            <p className="warning-banner">
              Em {monthLabel(overReserve.month)}, as faturas somam{' '}
              {money(overReserve.committed ?? 0)}, acima da reserva de{' '}
              {money(data!.settings.debt_budget)}. A projeção já considera o valor das faturas.
            </p>
          )}
          <div className="prototype-plan-grid">
            <section className="prototype-panel plan-payments">
              <header>
                <div>
                  <h2>O que pagar em {month}</h2>
                  <p>
                    {payments.length === 0
                      ? 'Nenhum pagamento registrado'
                      : `${payments.length} ${payments.length === 1 ? 'pagamento registrado' : 'pagamentos registrados'}`}
                    , faltam {money(Math.max(0, monthTarget - paid))}
                  </p>
                </div>
                <span className="prototype-tag">{money(monthTarget)} no mês</span>
              </header>
              {payments.map((entry) => (
                <div className="plan-payment paid" key={entry.id}>
                  <span className="plan-check">
                    <Check size={17} />
                  </span>
                  <div>
                    <strong>{entry.description}</strong>
                    <small>Pagamento registrado</small>
                  </div>
                  <span className="plan-payment-amount">
                    <strong>{money(entry.amount)}</strong>
                    <small>Pago em {dateLabel(entry.date)}</small>
                  </span>
                </div>
              ))}
              {pending.map(({ card, amount }) => (
                <div className="plan-payment" key={card.id}>
                  <Circle size={25} strokeWidth={1.4} className="muted" />
                  <div>
                    <strong>{card.name}</strong>
                    <small>
                      {(card.monthly_rate / 100).toLocaleString('pt-BR')}% ao mês · pagamento
                      sugerido
                    </small>
                  </div>
                  <span className="plan-payment-amount">
                    <strong>{money(amount)}</strong>
                    <small>Vence dia {card.due_day}</small>
                  </span>
                  {card.owner_id === session!.user.id && (
                    <Button onPress={() => setPayment({ card, amount })}>Marcar como pago</Button>
                  )}
                </div>
              ))}
              {!pending.length && !payments.length && (
                <p className="muted py-5">
                  {!plan.totalDebt
                    ? 'Nenhuma dívida de cartão em aberto.'
                    : bills
                      ? 'Nenhuma fatura vence neste mês.'
                      : 'Defina uma reserva mensal para distribuir os pagamentos.'}
                </p>
              )}
            </section>
            <aside className="prototype-panel plan-strategy plan-strategy-desktop">
              {strategyChoices}
            </aside>
          </div>
          <button className="mobile-plan-link" onClick={() => setStrategyOpen(true)}>
            <span>
              <small>Em que ordem pagar</small>
              <strong>
                {data!.settings.strategy === 'avalanche'
                  ? 'Maior juro primeiro'
                  : 'Menor dívida primeiro'}
              </strong>
            </span>
            <ChevronRight size={20} />
          </button>
          <Link className="mobile-plan-link" to="/projecao">
            <span>
              <small>Projeção</small>
              <strong>Como fica o saldo nos próximos 12 meses</strong>
            </span>
            <ChevronRight size={20} />
          </Link>
        </>
      )}
      {strategyOpen && (
        <Modal title="Estratégia de quitação" onClose={() => setStrategyOpen(false)}>
          <div className="plan-strategy">{strategyChoices}</div>
        </Modal>
      )}
      {budget && <PlanBudgetPanel onClose={() => setBudget(false)} />}
      {payment && (
        <CardPayment
          card={payment.card}
          suggestedAmount={payment.amount}
          onClose={() => setPayment(null)}
        />
      )}
    </>
  )
}
