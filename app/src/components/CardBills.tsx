import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Bar, BarChart, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import type { CreditCard } from '../../shared/types'
import { money } from '../lib/money'

type Bills = NonNullable<CreditCard['bills']>

const billMonth = (month: string) => {
  const date = new Date(`${month}-01T12:00:00Z`)
  const name = date
    .toLocaleDateString('pt-BR', { month: 'short', timeZone: 'UTC' })
    .replace('.', '')
  return `${name}/${month.slice(2, 4)}`
}

/** One bar per bill; picking a bar lists what is already committed to it. */
/**
 * Free limit once every bill up to the selected one is paid, assuming no new purchases: the used
 * limit is the sum of the open and future bills.
 */
function freeLimitAfter(bills: Bills, index: number, limit: number, debt: number) {
  const paid = bills.slice(0, index + 1).reduce((sum, item) => sum + item.amount, 0)
  return Math.min(limit, Math.max(0, limit - debt + paid))
}

export function CardBills({
  bills,
  dueDay,
  limit = 0,
  debt = 0,
}: {
  bills: Bills
  dueDay: number
  limit?: number
  debt?: number
}) {
  const [index, setIndex] = useState(0)
  const bill = bills[index]
  const lastDay = new Date(
    Date.UTC(Number(bill.month.slice(0, 4)), Number(bill.month.slice(5, 7)), 0),
  ).getUTCDate()
  const due = `${String(Math.min(dueDay, lastDay)).padStart(2, '0')}/${bill.month.slice(5, 7)}`
  const data = bills.map((item, position) => ({
    label: billMonth(item.month),
    amount: item.amount,
    position,
  }))
  return (
    <section className="card-bills" aria-label="Faturas do cartão">
      <h2>Faturas</h2>
      <div
        className="card-bills-chart"
        role="img"
        aria-label={`Faturas de ${billMonth(bills[0].month)} a ${billMonth(bills.at(-1)!.month)}`}
      >
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={data} margin={{ top: 8, right: 0, left: 0, bottom: 0 }} barGap={2}>
            <XAxis
              dataKey="label"
              tick={{ fill: 'var(--text-secondary)', fontSize: 12 }}
              tickLine={false}
              axisLine={{ stroke: 'var(--border-default)' }}
              interval={0}
            />
            <YAxis hide />
            <Tooltip
              cursor={{ fill: 'var(--surface-hover)' }}
              separator=": "
              formatter={(value) => [money(Number(value)), 'Fatura']}
              contentStyle={{
                background: 'var(--surface-card)',
                borderColor: 'var(--border-default)',
                borderRadius: 8,
                color: 'var(--text-primary)',
              }}
            />
            <Bar
              dataKey="amount"
              radius={[4, 4, 0, 0]}
              maxBarSize={36}
              isAnimationActive={false}
              cursor="pointer"
              onClick={(_, position) => setIndex(position)}
            >
              {data.map((item) => (
                <Cell
                  key={item.label}
                  fill="var(--brand-green)"
                  fillOpacity={item.position === index ? 1 : 0.3}
                />
              ))}
            </Bar>
          </BarChart>
        </ResponsiveContainer>
      </div>
      <header className="card-bills-detail">
        <button
          aria-label="Fatura anterior"
          disabled={index === 0}
          onClick={() => setIndex(index - 1)}
        >
          <ChevronLeft size={18} />
        </button>
        <div>
          <span>
            Fatura de {billMonth(bill.month)}
            {index === 0 ? ' · atual' : ''}
          </span>
          <strong>{money(bill.amount)}</strong>
          <small>Vence {due}</small>
          {limit > 0 && (
            <small className="card-bills-free">
              Pagando {index === 0 ? 'esta fatura' : `as faturas até ${billMonth(bill.month)}`}, o
              limite livre fica em{' '}
              <strong>{money(freeLimitAfter(bills, index, limit, debt))}</strong> de {money(limit)}
            </small>
          )}
        </div>
        <button
          aria-label="Próxima fatura"
          disabled={index === bills.length - 1}
          onClick={() => setIndex(index + 1)}
        >
          <ChevronRight size={18} />
        </button>
      </header>
      {bill.items?.length ? (
        <ul className="card-bills-items">
          {bill.items.map((item, position) => (
            <li key={`${item.description}-${position}`}>
              <span>
                {item.description}
                {item.installment && <small>Parcela {item.installment}</small>}
              </span>
              <strong className={item.amount < 0 ? 'text-ink-green' : ''}>
                {item.amount < 0 ? `− ${money(-item.amount)}` : money(item.amount)}
              </strong>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="muted">
        {index === 0
          ? 'A fatura atual soma compras lançadas e pendentes.'
          : 'Só as parcelas já compradas. Novas compras ainda entram nesta fatura.'}
      </p>
    </section>
  )
}
