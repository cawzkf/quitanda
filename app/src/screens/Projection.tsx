import { useState } from 'react'
import { ChevronLeft } from 'lucide-react'
import { Link } from 'react-router'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { money, monthLabel, download } from '../lib/money'
import { followsBills } from '../../shared/finance'
import type { DebtMode } from '../../shared/types'
import {
  currentMonthSpending,
  paymentsOf,
  plannedSpending,
  projectBalances,
} from '../../shared/projection'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { BudgetForm } from '../components/FinancialForms'

export default function Projection() {
  const { data, mutate, notify } = useApp()
  const [budget, setBudget] = useState(false)
  const [busy, setBusy] = useState(false)
  const [scenario, setScenario] = useState<'base' | 'income' | 'saving'>('base')
  const bills = followsBills(data!.settings)
  const changeMode = async (debt_mode: DebtMode) => {
    setBusy(true)
    try {
      await mutate('/settings', 'PATCH', { ...data!.settings, debt_mode })
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const shared = data!.scope === 'nossa'
  const hasAssumptions = data!.settings.monthly_income > 0 || data!.settings.budget > 0
  const spending = plannedSpending(data!)
  const simulated = data!.wishes.filter((wish) => wish.simulate)
  const saving = (month: string) => (scenario === 'saving' && month !== data!.month ? 50000 : 0)
  const incomeFactor = (index: number) => (scenario === 'income' && index <= 3 ? 0.8 : 1)
  const plain = projectBalances(data!, { incomeFactor, extra: saving })
  const purchases = paymentsOf(simulated)
  const chart = simulated.length
    ? projectBalances(data!, {
        incomeFactor,
        extra: (month) => saving(month) + purchases(month),
      }).map((point, index) => ({ ...point, base: plain[index].balance }))
    : plain
  const end = chart.at(-1)!
  const tightest = chart
    .slice(1)
    .reduce((min, row) => (row.balance < min.balance ? row : min), chart[1])
  return (
    <>
      <Link className="mobile-projection-back" to="/plano">
        <ChevronLeft size={20} />
        Plano
      </Link>
      <PageHeader
        title="Projeção"
        subtitle={`Como fica ${shared ? 'o dinheiro de vocês' : 'seu dinheiro'} até ${monthLabel(end.month)}`}
        actions={
          <Button
            onPress={() =>
              download(
                `quitanda-projecao-${data!.month}.csv`,
                '\uFEFFmes;saldo_estimado\n' +
                  chart
                    .map(
                      (row) => `${row.month};${(row.balance / 100).toFixed(2).replace('.', ',')}`,
                    )
                    .join('\n'),
                'text/csv;charset=utf-8',
              )
            }
          >
            Exportar
          </Button>
        }
      />
      {!hasAssumptions ? (
        <section className="prototype-panel projection-empty">
          <Empty
            title={`Ainda estamos conhecendo ${shared ? 'os gastos de vocês' : 'seus gastos'}`}
            action={
              <Button variant="primary" onPress={() => setBudget(true)}>
                Definir receita e orçamento
              </Button>
            }
          >
            Defina seus valores mensais para começar a projeção. Ela fica mais útil conforme{' '}
            {shared ? 'vocês' : 'você'}
            registram os gastos.
          </Empty>
        </section>
      ) : (
        <>
          <div className="prototype-projection-top">
            <section className="prototype-panel projection-destination">
              <p>
                Em {monthLabel(end.month)}, {shared ? 'vocês devem' : 'você deve'} ter
              </p>
              <strong>
                {money(end.balance)} <small>na conta</small>
              </strong>
              <p>
                Simulação com a receita e{' '}
                {data!.settings.budget ? 'o orçamento informados' : 'os gastos estimados'},{' '}
                {bills ? 'pagando as faturas já comprometidas' : 'antecipando com a reserva'}, sem
                novas dívidas.
              </p>
              {data!.settings.budget > 0 && <BudgetMeter />}
              <div className="projection-chips">
                <div>
                  <span>Dívidas zeradas</span>
                  <strong>
                    {data!.plan.payoffDate
                      ? monthLabel(data!.plan.payoffDate)
                      : data!.plan.totalDebt
                        ? 'Revise o plano'
                        : 'Sem dívidas'}
                  </strong>
                </div>
                <div>
                  <span>Depois disso, sobra</span>
                  <strong>{money(data!.settings.monthly_income - spending)} por mês</strong>
                </div>
              </div>
            </section>
            <aside className="projection-tight">
              <span>Mês mais apertado</span>
              <h2>{monthLabel(tightest.month).split(' de ')[0]}</h2>
              <p>
                Saldo estimado de {money(tightest.balance)}. Revise as receitas e os gastos
                previstos para manter uma reserva.
              </p>
              <Button variant="primary" onPress={() => setBudget(true)}>
                Ajustar orçamento
              </Button>
            </aside>
          </div>
          <section className="prototype-panel projection-chart">
            <header>
              <h2>Saldo em conta, mês a mês</h2>
              <span>
                <i /> Mais provável
              </span>
            </header>
            <div
              className="chart-container"
              role="img"
              aria-label={`Saldo estimado em doze meses: ${money(end.balance)}`}
            >
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 20, right: 15, left: 0, bottom: 0 }}>
                  <CartesianGrid vertical={false} stroke="var(--border-default)" />
                  <XAxis
                    dataKey="month"
                    tickFormatter={(month) => monthLabel(month).split(' de ')[0].slice(0, 3)}
                    minTickGap={12}
                    tick={{ fill: 'var(--text-secondary)', fontSize: 12 }}
                    tickLine={false}
                    axisLine={false}
                  />
                  <YAxis
                    tickFormatter={(value) =>
                      value === 0 ? 'R$ 0' : `R$ ${Math.round(value / 100000)} mil`
                    }
                    tick={{ fill: 'var(--text-secondary)', fontSize: 12 }}
                    axisLine={false}
                    tickLine={false}
                    width={70}
                  />
                  <Tooltip
                    formatter={(value) => money(Number(value))}
                    labelFormatter={(label) => monthLabel(String(label))}
                    contentStyle={{
                      background: 'var(--surface-card)',
                      borderColor: 'var(--border-default)',
                      borderRadius: 8,
                    }}
                  />
                  <Area
                    type="linear"
                    dataKey="balance"
                    name="Saldo estimado"
                    stroke="var(--brand-green)"
                    strokeWidth={3}
                    fill="var(--brand-green-soft)"
                    isAnimationActive={false}
                  />
                  {simulated.length > 0 && (
                    <Area
                      type="linear"
                      dataKey="base"
                      name="Sem os desejos"
                      stroke="var(--text-secondary)"
                      strokeWidth={2}
                      strokeDasharray="6 4"
                      fill="none"
                      isAnimationActive={false}
                    />
                  )}
                </AreaChart>
              </ResponsiveContainer>
            </div>
            <footer>
              <p>
                Baseado na receita de {money(data!.settings.monthly_income)} e{' '}
                {data!.settings.budget ? 'no orçamento' : 'nos gastos estimados'} de{' '}
                {money(spending)} por mês.
                {simulated.length > 0 &&
                  ` Inclui ${simulated.map((wish) => wish.name).join(', ')}; a linha tracejada mostra o saldo sem ${simulated.length === 1 ? 'essa compra' : 'essas compras'}.`}
              </p>
              <button onClick={() => setBudget(true)}>Editar</button>
            </footer>
          </section>
          <div
            className="projection-scenarios"
            role="group"
            aria-label="Forma de pagamento das dívidas"
          >
            <strong>Dívidas:</strong>
            <button aria-pressed={bills} disabled={busy} onClick={() => void changeMode('bills')}>
              seguir as faturas
            </button>
            <button aria-pressed={!bills} disabled={busy} onClick={() => void changeMode('early')}>
              antecipar com a reserva
            </button>
          </div>
          <div className="projection-scenarios">
            <strong>E se…</strong>
            <button
              aria-pressed={scenario === 'income'}
              onClick={() => setScenario(scenario === 'income' ? 'base' : 'income')}
            >
              a renda cair 20% por 3 meses?
            </button>
            <button
              aria-pressed={scenario === 'saving'}
              onClick={() => setScenario(scenario === 'saving' ? 'base' : 'saving')}
            >
              guardarmos R$ 500,00 por mês?
            </button>
            <Link to="/conversar">Conversar sobre a projeção →</Link>
          </div>
        </>
      )}
      {budget && <BudgetForm onClose={() => setBudget(false)} />}
    </>
  )
}

/** Month budget bar, styled like the category limits; once blown, this month is projected at the current pace. */
function BudgetMeter() {
  const { data } = useApp()
  const { budget } = data!.settings
  const { spent } = data!.summary
  const pace = currentMonthSpending(data!)
  const remaining = budget - spent
  const severity = remaining < 0 ? 'over' : spent >= budget * 0.9 ? 'near' : 'ok'
  return (
    <div className={`spending-limit projection-budget ${severity}`}>
      <div className="spending-limit-heading">
        <strong>Orçamento do mês</strong>
        <span className="spending-limit-status">
          {remaining < 0 ? 'Passou ' : 'Faltam '}
          {money(Math.abs(remaining))}
        </span>
      </div>
      <div
        className="spending-limit-track"
        role="meter"
        aria-label="Orçamento do mês"
        aria-valuemin={0}
        aria-valuemax={budget}
        aria-valuenow={Math.min(spent, budget)}
        aria-valuetext={`${money(spent)} de ${money(budget)}`}
      >
        <span style={{ width: `${Math.min(100, (spent / budget) * 100)}%` }} />
      </div>
      <p>
        {money(spent)} de {money(budget)}
        {remaining < 0 &&
          `. O orçamento estourou: este mês a projeção usa o ritmo atual de ${money(pace)}; nos próximos, volta ao orçamento.`}
      </p>
    </div>
  )
}
