import { useState } from 'react'
import { Eye, EyeOff, Tag } from 'lucide-react'
import { Button as AriaButton, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components'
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
  selecting = false,
  selected,
  onToggle,
}: {
  entries: Entry[]
  /** In selection mode, own entries get a checkbox and the row toggles it. */
  selecting?: boolean
  selected?: Set<string>
  onToggle?: (entry: Entry) => void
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
  const toggleHidden = async (entry: Entry) => {
    setBusy(entry.id)
    try {
      await mutate(`/entries/${entry.id}/hidden`, 'PATCH', { hidden: !entry.hidden })
      notify(
        entry.hidden
          ? `${entry.description} volta a aparecer na Nossa banca.`
          : `${entry.description} não aparece mais na Nossa banca.`,
      )
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setBusy(null)
    }
  }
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
              className={`spending-row ${unclassified(item) ? 'spending-pending-row' : ''} ${selecting && own ? 'selectable' : ''}`}
              key={item.id}
              onClick={selecting && own ? () => onToggle?.(item) : undefined}
            >
              {selecting && (
                <input
                  type="checkbox"
                  className="spending-check"
                  aria-label={`Selecionar ${item.description}`}
                  disabled={!own}
                  checked={!!selected?.has(item.id)}
                  onChange={() => onToggle?.(item)}
                  onClick={(event) => event.stopPropagation()}
                />
              )}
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
              {suggestion && own && !selecting && (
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
              {own && !selecting && session!.space && !item.space_id && (
                <button
                  className="spending-row-action"
                  aria-label={
                    item.hidden
                      ? `Mostrar ${item.description} na Nossa banca`
                      : `Esconder ${item.description} da Nossa banca`
                  }
                  title={item.hidden ? 'Escondido da Nossa banca' : 'Visível na Nossa banca'}
                  aria-pressed={!!item.hidden}
                  disabled={busy === item.id}
                  onClick={() => void toggleHidden(item)}
                >
                  {item.hidden ? (
                    <EyeOff size={15} aria-hidden="true" />
                  ) : (
                    <Eye size={15} aria-hidden="true" />
                  )}
                </button>
              )}
              {own && !selecting && (
                <MenuTrigger>
                  <AriaButton
                    className="spending-row-action"
                    aria-label={`Mudar categoria de ${item.description}`}
                    isDisabled={busy === item.id}
                  >
                    <Tag size={15} aria-hidden="true" />
                  </AriaButton>
                  <Popover className="spending-popover" placement="bottom end">
                    <Menu
                      aria-label={`Categoria de ${item.description}`}
                      onAction={(key) => void changeCategory(item, String(key))}
                    >
                      {categories.map((category) => (
                        <MenuItem id={category} key={category}>
                          {categoryLabel(category)}
                          {item.category === category ? ' ✓' : ''}
                        </MenuItem>
                      ))}
                    </Menu>
                  </Popover>
                </MenuTrigger>
              )}
            </li>
          )
        })}
      </ul>
    </section>
  ))
}
