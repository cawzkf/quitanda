import { useState } from 'react'
import {
  Button as AriaButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  Separator,
} from 'react-aria-components'
import { categories, type Entry } from '../../shared/types'
import { useApp } from '../state/useApp'
import {
  categoryLabel,
  categoryNotice,
  dayLabel,
  groupDays,
  suggestedCategory,
  unclassified,
} from '../lib/spending'
import { money } from '../lib/money'
import { laterInstallment, ownMoney } from '../../shared/finance'
import { CategoryIcon } from './CategoryIcon'

export function SpendingLedger({
  entries,
  onEdit,
  onRemove,
}: {
  entries: Entry[]
  onEdit: (entry: Entry) => void
  onRemove: (entry: Entry) => void
}) {
  const { data, session, mutate, notify } = useApp()
  const [busy, setBusy] = useState<string | null>(null)
  const totals = new Map<string, number>()
  for (const entry of data!.entries)
    if (
      entry.kind === 'expense' &&
      entry.date.startsWith(data!.month) &&
      !laterInstallment(entry.installment) &&
      !ownMoney(entry)
    )
      totals.set(entry.category, (totals.get(entry.category) ?? 0) + entry.amount)
  const changeCategory = async (entry: Entry, category: string) => {
    setBusy(entry.id)
    try {
      notify(
        categoryNotice(
          await mutate<{ updated?: number }>(`/entries/${entry.id}/category`, 'PATCH', {
            category,
          }),
        ),
      )
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setBusy(null)
    }
  }
  return groupDays(entries).map(([date, entries]) => (
    <section className="spending-day" key={date}>
      <header>
        <h2>{dayLabel(date, data!.today)}</h2>
        <span>{money(entries.reduce((sum, entry) => sum + entry.amount, 0))}</span>
      </header>
      <ul>
        {entries.map((item) => {
          const source = data!.cards.find((card) => card.id === item.card_id)?.name
          const suggestion = unclassified(item) ? suggestedCategory(item.description) : undefined
          const own = item.owner_id === session!.user.id
          const limit = data!.categoryLimits.find((limit) => limit.category === item.category)
          const used = totals.get(item.category) ?? 0
          const later = laterInstallment(item.installment)
          const exceeded = !later && limit !== undefined && used > limit.amount
          const initials = item.space_id
            ? session!.members
                .map((member) => member.name[0])
                .slice(0, 2)
                .join('')
            : item.owner_name[0]
          return (
            <li
              className={`spending-row ${unclassified(item) ? 'spending-pending-row' : ''}`}
              key={item.id}
            >
              <CategoryIcon category={suggestion ?? item.category} />
              <div className="spending-description">
                <strong>{item.description}</strong>
                <div className="spending-meta">
                  <span className={unclassified(item) ? 'spending-category-pending' : ''}>
                    {categoryLabel(item.category)}
                  </span>
                  {source && <span>· {source}</span>}
                  {item.bank_account_id && <span>· Banco conectado</span>}
                  {item.bank_pending ? <span className="spending-pending">Pendente</span> : null}
                  {item.installment && (
                    <span
                      className="spending-installment"
                      title={
                        later
                          ? 'Parcela de uma compra anterior: já faz parte da dívida do cartão e não usa o orçamento do mês.'
                          : undefined
                      }
                    >
                      Parcela {item.installment}
                      {later ? ' · fora do orçamento' : ''}
                    </span>
                  )}
                  {exceeded && (
                    <span className="spending-exceeded">
                      Estourou {categoryLabel(item.category)}
                    </span>
                  )}
                </div>
              </div>
              {suggestion && own && (
                <div className="spending-suggestion">
                  <span>Parece {categoryLabel(suggestion)}</span>
                  <button
                    disabled={busy === item.id}
                    onClick={() => void changeCategory(item, suggestion)}
                  >
                    Aceitar
                  </button>
                </div>
              )}
              {own && (
                <MenuTrigger>
                  <AriaButton
                    className={`spending-row-action ${suggestion ? 'with-suggestion' : ''}`}
                    aria-label={`Ações de ${item.description}`}
                    isDisabled={busy === item.id}
                  >
                    Mudar categoria
                  </AriaButton>
                  <Popover className="spending-popover" placement="bottom end">
                    <Menu
                      aria-label={`Categoria de ${item.description}`}
                      onAction={(key) => {
                        if (key === 'edit') onEdit(item)
                        else if (key === 'delete') onRemove(item)
                        else void changeCategory(item, String(key))
                      }}
                    >
                      {categories.map((category) => (
                        <MenuItem id={category} key={category}>
                          {categoryLabel(category)}
                          {item.category === category ? ' ✓' : ''}
                        </MenuItem>
                      ))}
                      <Separator />
                      <MenuItem id="edit">Editar lançamento</MenuItem>
                      <MenuItem id="delete" isDisabled={!!item.bank_account_id}>
                        Excluir lançamento
                      </MenuItem>
                    </Menu>
                  </Popover>
                </MenuTrigger>
              )}
              <span
                className={`spending-owner ${item.space_id ? 'shared' : ''}`}
                title={`${item.owner_name}${item.space_id ? ' · Nossa banca' : ''}`}
              >
                {initials.toUpperCase()}
              </span>
              <strong
                className={`spending-amount ${item.kind === 'income' ? 'text-ink-green' : ''}`}
              >
                {item.kind === 'expense' ? '- ' : '+ '}
                {money(item.amount)}
              </strong>
            </li>
          )
        })}
      </ul>
    </section>
  ))
}
