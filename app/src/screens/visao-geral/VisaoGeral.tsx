import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router'
import { ArrowRight, Check, Plus } from 'lucide-react'
import type { Bill } from '../../../shared/types'
import { PageHeader } from '../../app/AppShell'
import { Button } from '../../components/ui/Button'
import { Card, CardHeader } from '../../components/ui/Card'
import { Modal } from '../../components/ui/Modal'
import { AsyncForm } from '../../components/ui/Forms'
import { EntryForm, BillForm, BudgetForm } from '../../components/FinancialForms'
import { BillsManager } from '../../components/BillsManager'
import { ImportForm } from '../../components/ImportForm'
import { useApp } from '../../state/useApp'
import { useBanca } from '../../state/bancaContext'
import { money, dateLabel, monthLabel } from '../../lib/money'

function Tips({ onBudget }: { onBudget: () => void }) {
  const { data, session } = useApp()
  const [index, setIndex] = useState(0)
  const navigate = useNavigate()
  const tips = [
    {
      title: 'Dê um destino para cada real',
      tasks: [
        { done: data!.settings.budget > 0, label: 'Definir um orçamento mensal' },
        { done: data!.hasEntries, label: 'Registrar receitas e gastos' },
        { done: data!.settings.debt_budget > 0, label: 'Separar uma reserva para quitar dívidas' },
      ],
      action: 'Ajustar orçamento',
      click: onBudget,
    },
    {
      title: 'Planos compartilhados, com privacidade',
      tasks: [
        { done: !!session!.space, label: 'Criar ou entrar na Nossa banca' },
        { done: session!.members.length > 1, label: 'Convidar a outra pessoa' },
        {
          done: data!.scope === 'nossa' && data!.hasEntries,
          label: 'Registrar uma despesa compartilhada',
        },
      ],
      action: 'Ver Nossa banca',
      click: () => navigate('/convidar'),
    },
    {
      title: 'Um caminho claro até zerar',
      tasks: [
        { done: data!.cards.length > 0, label: 'Cadastrar os cartões e taxas' },
        { done: data!.settings.debt_budget > 0, label: 'Definir quanto reservar por mês' },
        {
          done: data!.plan.feasible && data!.plan.totalDebt > 0,
          label: 'Conferir a simulação do plano',
        },
      ],
      action: 'Ver plano de quitação',
      click: () => navigate('/plano'),
    },
  ]
  const tip = tips[index]
  return (
    <section className="overview-tips">
      <div className="tips-toolbar">
        <button onClick={() => setIndex((index + 2) % 3)} aria-label="Dica anterior">
          <img src="/figma/frame1.svg" width="16" height="16" alt="" />
          Dicas
        </button>
        <span>
          {index + 1} de {tips.length}
        </span>
        <button onClick={() => setIndex((index + 1) % 3)} aria-label="Próxima dica">
          <img src="/figma/frame2.svg" width="16" height="16" alt="" />
        </button>
      </div>
      <div className="tips-content">
        <time>
          {new Date(data!.today + 'T12:00:00Z').toLocaleDateString('pt-BR', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
            timeZone: 'UTC',
          })}
        </time>
        <h2>{tip.title}</h2>
        <ul>
          {tip.tasks.map((task) => (
            <li key={task.label}>
              <span
                className={task.done ? 'task-check done' : 'task-check'}
                aria-label={task.done ? 'Concluído' : 'Pendente'}
              >
                {task.done && <img src="/figma/frame3.svg" width="12" height="12" alt="" />}
              </span>
              <span className={task.done ? 'muted' : ''}>{task.label}</span>
            </li>
          ))}
        </ul>
        <table className="tips-table">
          <thead>
            <tr>
              <th>Neste mês</th>
              <th>Valor</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>Receitas recebidas</td>
              <td>{money(data!.summary.income)}</td>
            </tr>
            <tr>
              <td>Gastos registrados</td>
              <td>{money(data!.summary.spent)}</td>
            </tr>
          </tbody>
        </table>
        <Button variant="primary" onPress={tip.click}>
          {tip.action}
        </Button>
      </div>
    </section>
  )
}
export function VisaoGeral() {
  const { data, session, mutate, notify } = useApp()
  const { banca } = useBanca()
  const [form, setForm] = useState<'expense' | 'income' | 'bill' | 'import' | 'budget' | null>(null)
  const [pay, setPay] = useState<Bill | null>(null)
  const [billsOpen, setBillsOpen] = useState(false)
  const [editingBill, setEditingBill] = useState<Bill | null>(null)
  const navigate = useNavigate()
  const summary = data!.summary
  const plan = data!.plan
  const pending = data!.bills.filter((bill) => !bill.paid_entry_id)
  const spentRatio = data!.settings.budget ? summary.spent / data!.settings.budget : 0
  const ahead = data!.settings.budget > 0 && spentRatio > summary.monthRatio
  const firstNames =
    banca === 'nossa' && session!.members.length > 1
      ? session!.members.map((member) => member.name.split(' ')[0]).join(' e ')
      : session!.user.name.split(' ')[0]
  const [hour, setHour] = useState(() =>
    Number(
      new Intl.DateTimeFormat('pt-BR', {
        hour: '2-digit',
        hourCycle: 'h23',
        timeZone: 'America/Manaus',
      }).format(new Date()),
    ),
  )
  useEffect(() => {
    const timer = setInterval(
      () =>
        setHour(
          Number(
            new Intl.DateTimeFormat('pt-BR', {
              hour: '2-digit',
              hourCycle: 'h23',
              timeZone: 'America/Manaus',
            }).format(new Date()),
          ),
        ),
      60_000,
    )
    return () => clearInterval(timer)
  }, [])
  const greeting = hour < 5 || hour >= 18 ? 'Boa noite' : hour < 12 ? 'Bom dia' : 'Boa tarde'
  const date = new Date(data!.today + 'T12:00:00Z').toLocaleDateString('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  return (
    <>
      <PageHeader
        title={`${greeting}, ${firstNames}`}
        subtitle={date.charAt(0).toUpperCase() + date.slice(1)}
        actions={
          <>
            <Button onPress={() => setForm('import')}>Importar extrato</Button>
            <Button variant="primary" onPress={() => setForm('expense')}>
              Novo gasto
            </Button>
          </>
        }
      />
      {!data!.hasEntries && !data!.settings.opening_balance && !data!.bankBalance && (
        <div className="setup-banner">
          <div>
            <strong>Sua banca começa pelos seus números.</strong>
            <p>Defina o saldo inicial e o orçamento. Depois, registre receitas e gastos.</p>
          </div>
          <Button onPress={() => setForm('budget')}>
            Configurar minha banca <ArrowRight size={14} />
          </Button>
        </div>
      )}
      <div className="overview-grid">
        <section className="hero-hoje" aria-labelledby="hero-title">
          <img
            className="hero-fruit hero-fruit-1"
            src="/figma/fruit.svg"
            width="150"
            height="150"
            alt=""
          />
          <img
            className="hero-fruit hero-fruit-2"
            src="/figma/fruit1.svg"
            width="90"
            height="90"
            alt=""
          />
          <img
            className="hero-fruit hero-fruit-3"
            src="/figma/fruit2.svg"
            width="60"
            height="60"
            alt=""
          />
          <img className="hero-leaf" src="/figma/leaf.svg" width="64" height="28" alt="" />
          <h2 id="hero-title">Hoje dá para gastar</h2>
          <p className="hero-amount">
            <strong>{money(summary.dailyAllowance)}</strong>
            <span>por dia</span>
          </p>
          <p className="hero-note">
            Até o fim do mês, sem atrasar nenhuma conta e mantendo o plano de quitação.
            {data!.bankBalance && (
              <span>
                {' '}
                Saldo bancário consultado em{' '}
                {new Date(data!.bankBalance.updatedAt).toLocaleString('pt-BR')}. Novas movimentações
                dependem da sincronização.
              </span>
            )}
          </p>
          <ul className="hero-chips">
            {[
              { label: 'Em conta', value: summary.balance },
              { label: 'Separado para contas', value: summary.reserved },
              { label: 'Sobra após reservas', value: summary.available },
            ].map((chip) => (
              <li key={chip.label}>
                <span>{chip.label}</span>
                <strong>{money(chip.value)}</strong>
              </li>
            ))}
          </ul>
        </section>
        <Card className="overview-debt">
          <div className="mobile-debt-summary">
            <header>
              <span>Livres de dívidas em</span>
              <strong>{Math.round(plan.paidRatio * 100)}% quitado</strong>
            </header>
            <h2>
              {plan.payoffDate
                ? monthLabel(plan.payoffDate)
                : plan.totalDebt
                  ? 'Ajuste o orçamento'
                  : 'Nenhuma dívida'}
            </h2>
            <div className="progress-track">
              <span style={{ width: `${plan.paidRatio * 100}%` }} />
            </div>
            <button className="sr-only" onClick={() => navigate('/plano')}>
              Ver plano de quitação
            </button>
          </div>
          <CardHeader
            title="Caminho até zerar"
            action={
              <Button variant="ghost" onPress={() => navigate('/plano')}>
                Ver plano →
              </Button>
            }
          />
          <p className="debt-headline">
            <strong>{Math.round(plan.paidRatio * 100)}%</strong>
            <span>já quitado</span>
          </p>
          <div
            className="debt-track"
            role="progressbar"
            aria-label="Dívida quitada"
            aria-valuenow={Math.round(plan.paidRatio * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
          >
            <div style={{ width: `${plan.paidRatio * 100}%` }} />
            {data!.cards.slice(0, 3).map((card, index, list) => (
              <span
                className="debt-milestone"
                key={card.id}
                style={{ left: `${((index + 1) / list.length) * 96}%` }}
              >
                <img src="/figma/milestone-inter.svg" width="12" height="12" alt="" />
                <small>{card.name}</small>
              </span>
            ))}
          </div>
          <div className="debt-date">
            <span>
              <small>{plan.totalDebt ? 'Previsão de quitação' : 'Saldo devedor registrado'}</small>
              <strong>
                {plan.payoffDate
                  ? monthLabel(plan.payoffDate)
                  : plan.totalDebt
                    ? 'Ajuste o orçamento'
                    : 'Nenhuma dívida'}
              </strong>
            </span>
            {plan.payoffDate && plan.months.length > 0 && (
              <small>
                {plan.months.length} {plan.months.length === 1 ? 'mês' : 'meses'}
              </small>
            )}
          </div>
        </Card>
        <Card className="overview-bills">
          <CardHeader
            title="Próximas contas"
            action={
              <Button variant="ghost" onPress={() => setForm('bill')}>
                Adicionar conta +
              </Button>
            }
          />
          {pending.length ? (
            <ul className="bill-list">
              {pending.slice(0, 6).map((bill) => (
                <li key={bill.id}>
                  <span
                    className={bill.due_date <= data!.today ? 'bill-date overdue' : 'bill-date'}
                  >
                    <strong>{bill.due_date.slice(-2)}</strong>
                    <small>
                      {new Date(bill.due_date + 'T12:00:00Z')
                        .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
                        .replace('.', '')
                        .toUpperCase()}
                    </small>
                  </span>
                  <span className="bill-description">
                    <strong>{bill.description}</strong>
                    <small>
                      {bill.owner_name} ·{' '}
                      {bill.due_date < data!.today
                        ? 'Em atraso'
                        : `Vence ${dateLabel(bill.due_date)}`}
                    </small>
                  </span>
                  <strong>{money(bill.amount)}</strong>
                  {bill.owner_id === session!.user.id && (
                    <button
                      className="pay-bill"
                      aria-label={`Marcar ${bill.description} como paga`}
                      title="Marcar como paga"
                      onClick={() => setPay(bill)}
                    >
                      <Check size={16} />
                    </button>
                  )}
                </li>
              ))}
            </ul>
          ) : (
            <div className="bills-empty">
              <span className="empty-icon">
                <Check size={22} />
              </span>
              <h3>Nenhuma conta em aberto</h3>
              <p>
                Cadastre aluguel, internet ou outras contas para reservar o valor antes de gastar.
              </p>
              <Button onPress={() => setForm('bill')}>Adicionar primeira conta</Button>
            </div>
          )}
          {data!.bills.some((bill) => bill.paid_entry_id) && (
            <details className="paid-bills">
              <summary>
                Contas pagas ({data!.bills.filter((bill) => bill.paid_entry_id).length})
              </summary>
              {data!.bills
                .filter((bill) => bill.paid_entry_id)
                .map((bill) => (
                  <div key={bill.id}>
                    <span>{bill.description}</span>
                    <strong>{money(bill.amount)}</strong>
                  </div>
                ))}
            </details>
          )}
          <div className="bills-actions">
            <Button variant="ghost" className="mt-auto" onPress={() => setForm('income')}>
              <Plus size={14} />
              Registrar uma receita
            </Button>
            <Button variant="ghost" className="bills-all" onPress={() => setBillsOpen(true)}>
              Ver todas as contas →
            </Button>
          </div>
        </Card>
        <Tips onBudget={() => setForm('budget')} />
        <section className="overview-spending">
          <div>
            <span>Gastos de {monthLabel(data!.month).split(' de ')[0]}</span>
            <strong>{money(summary.spent)}</strong>
          </div>
          <div className="spending-pace">
            <div
              className="progress-track"
              role="progressbar"
              aria-label="Orçamento utilizado"
              aria-valuenow={Math.round(Math.min(100, spentRatio * 100))}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <span
                style={{
                  width: `${Math.min(100, spentRatio * 100)}%`,
                  background: ahead ? 'var(--brand-orange-strong)' : 'var(--brand-green)',
                }}
              />
              <i style={{ left: `${summary.monthRatio * 100}%` }} />
            </div>
            <p className={ahead ? 'text-ink-orange' : 'text-ink-green'}>
              {data!.settings.budget
                ? `${Math.round(spentRatio * 100)}% do orçamento em ${Math.round(summary.monthRatio * 100)}% dos dias do mês`
                : 'Defina seu orçamento para acompanhar o ritmo do mês.'}
            </p>
          </div>
          {ahead && (
            <span className="pace-alert">
              <img src="/figma/frame4.svg" width="14" height="14" alt="" />
              Gastos acima do ritmo do mês
            </span>
          )}
          <Button variant="ghost" onPress={() => navigate('/gastos')}>
            Ver gastos →
          </Button>
        </section>
      </div>
      {form === 'expense' && <EntryForm onClose={() => setForm(null)} />}
      {form === 'income' && <EntryForm kind="income" onClose={() => setForm(null)} />}
      {form === 'bill' && <BillForm onClose={() => setForm(null)} />}
      {form === 'import' && <ImportForm onClose={() => setForm(null)} />}
      {form === 'budget' && <BudgetForm onClose={() => setForm(null)} />}
      {billsOpen && (
        <BillsManager
          onClose={() => setBillsOpen(false)}
          onEdit={(bill) => {
            setBillsOpen(false)
            setEditingBill(bill)
          }}
          onPay={(bill) => {
            setBillsOpen(false)
            setPay(bill)
          }}
        />
      )}
      {editingBill && <BillForm bill={editingBill} onClose={() => setEditingBill(null)} />}
      {pay && (
        <Modal title="Confirmar conta paga" onClose={() => setPay(null)}>
          <AsyncForm
            submitLabel="Já paguei, registrar"
            onCancel={() => setPay(null)}
            onSubmit={async () => {
              await mutate(`/bills/${pay.id}/pay`, 'POST', {})
              notify('Conta marcada como paga e gasto registrado.')
              setPay(null)
            }}
          >
            <p>
              Você já pagou <strong>{pay.description}</strong>, de{' '}
              <strong>{money(pay.amount)}</strong>, no seu banco?
            </p>
            <p className="muted">
              A confirmação cria um gasto nesta banca e retira a conta das reservas. Não realiza
              transferências.
            </p>
          </AsyncForm>
        </Modal>
      )}
    </>
  )
}
