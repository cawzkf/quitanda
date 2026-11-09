import { useApp } from '../state/useApp'
import { categoryLabel, limitCategories } from '../lib/spending'
import { money } from '../lib/money'
import { laterInstallment, ownMoney } from '../../shared/finance'
import { CategoryIcon } from './CategoryIcon'

export function SpendingLimits({ onEdit }: { onEdit: () => void }) {
  const { data } = useApp()
  const spent = new Map<string, number>()
  for (const entry of data!.entries)
    if (
      entry.kind === 'expense' &&
      entry.date.startsWith(data!.month) &&
      !laterInstallment(entry.installment) &&
      !ownMoney(entry)
    )
      spent.set(entry.category, (spent.get(entry.category) ?? 0) + entry.amount)
  const visible = limitCategories.filter(
    (category, index) =>
      index < 5 ||
      spent.has(category) ||
      data!.categoryLimits.some((limit) => limit.category === category),
  )
  return (
    <aside className="spending-limits" aria-label="Limites do mês">
      <header>
        <h2>Limites do mês</h2>
        <button onClick={onEdit}>Editar</button>
      </header>
      {visible.map((category) => {
        const used = spent.get(category) ?? 0
        const limit = data!.categoryLimits.find((limit) => limit.category === category)
        const remaining = limit === undefined ? null : limit.amount - used
        const severity =
          remaining !== null && remaining < 0
            ? 'over'
            : limit && used >= limit.amount * 0.9
              ? 'near'
              : 'ok'
        const percent = limit
          ? Math.min(100, limit.amount === 0 ? (used > 0 ? 100 : 0) : (used / limit.amount) * 100)
          : 0
        return (
          <div className={`spending-limit ${severity}`} key={category}>
            <div className="spending-limit-heading">
              <CategoryIcon category={category} />
              <strong>{categoryLabel(category)}</strong>
              {remaining === null ? (
                <button onClick={onEdit}>Definir limite</button>
              ) : (
                <span className="spending-limit-status">
                  {remaining < 0 ? 'Passou ' : 'Faltam '}
                  {money(Math.abs(remaining))}
                </span>
              )}
            </div>
            <div
              className="spending-limit-track"
              role={limit ? 'meter' : undefined}
              aria-label={`Limite de ${categoryLabel(category)}`}
              aria-valuemin={limit ? 0 : undefined}
              aria-valuemax={limit ? Math.max(1, limit.amount) : undefined}
              aria-valuenow={limit ? Math.min(used, limit.amount) : undefined}
              aria-valuetext={limit ? `${money(used)} de ${money(limit.amount)}` : undefined}
            >
              <span style={{ width: `${percent}%` }} />
            </div>
            <p>
              {money(used)}
              {limit ? ` de ${money(limit.amount)}` : ' · Sem limite definido'}
            </p>
          </div>
        )
      })}
    </aside>
  )
}
