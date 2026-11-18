import { useState } from 'react'
import { useSearchParams } from 'react-router'
import { ChevronDown, ChevronLeft, ChevronRight, MoreHorizontal, Search } from 'lucide-react'
import { Button as AriaButton, Menu, MenuItem, MenuTrigger, Popover } from 'react-aria-components'
import { categories, type Entry } from '../../shared/types'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { money, monthLabel, download } from '../lib/money'
import {
  categoryLabel,
  categoryNotice,
  shiftMonth,
  suggestedCategory,
  unclassified,
} from '../lib/spending'
import { cardRefund, laterInstallment, ownMoney } from '../../shared/finance'
import { MonthField, MonthPicker } from '../components/ui/MonthPicker'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Modal } from '../components/ui/Modal'
import { AsyncForm, Field } from '../components/ui/Forms'
import { EntryForm } from '../components/FinancialForms'
import { ImportForm } from '../components/ImportForm'
import { CategoryLimitsForm } from '../components/CategoryLimitsForm'
import { SpendingLedger } from '../components/SpendingLedger'
import { SpendingLimits } from '../components/SpendingLimits'
import './spending-mobile.css'

export default function Spending() {
  const { data, session, month, setMonth, mutate, notify } = useApp()
  const { banca } = useBanca()
  const [params, setParams] = useSearchParams()
  const [search, setSearch] = useState(params.get('busca') ?? '')
  const [category, setCategory] = useState('')
  const [card, setCard] = useState('')
  const [owner, setOwner] = useState('')
  const [uncategorized, setUncategorized] = useState(false)
  const [type, setType] = useState<'expense' | 'income'>('expense')
  const [entry, setEntry] = useState<'expense' | 'income' | null>(null)
  const [importing, setImporting] = useState(params.get('importar') === '1')
  const [limits, setLimits] = useState(false)
  const [mobileFilters, setMobileFilters] = useState(false)
  const [remove, setRemove] = useState<Entry[] | null>(null)
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const toggle = (entry: Entry) =>
    setSelected((current) => {
      const next = new Set(current)
      if (!next.delete(entry.id)) next.add(entry.id)
      return next
    })
  const stopSelecting = () => {
    setSelecting(false)
    setSelected(new Set())
  }
  const [editing, setEditing] = useState<Entry | null>(null)
  const [acceptingCategory, setAcceptingCategory] = useState<string | null>(null)
  const acceptCategory = async (item: Entry, suggestion: string) => {
    if (acceptingCategory || item.owner_id !== session!.user.id) return
    setAcceptingCategory(item.id)
    try {
      notify(
        categoryNotice(
          await mutate<{ updated?: number }>(`/entries/${item.id}/category`, 'PATCH', {
            category: suggestion,
          }),
        ),
      )
    } catch (error) {
      notify((error as Error).message)
    } finally {
      setAcceptingCategory(null)
    }
  }
  const closeImport = () => {
    setImporting(false)
    if (params.has('importar'))
      setParams(
        (current) => {
          const next = new URLSearchParams(current)
          next.delete('importar')
          return next
        },
        { replace: true },
      )
  }
  const monthEntries = data!.entries.filter(
    (entry) =>
      entry.date.startsWith(month) && (cardRefund(entry) ? 'expense' : entry.kind) === type,
  )
  const picked = monthEntries.filter((entry) => selected.has(entry.id))
  const deletable = picked.filter((entry) => !entry.bank_account_id)
  const total = monthEntries
    .filter(
      (entry) =>
        !laterInstallment(entry.installment) &&
        !ownMoney(entry) &&
        (type === 'expense' || !entry.card_id),
    )
    .reduce((sum, entry) => sum + (cardRefund(entry) ? -entry.amount : entry.amount), 0)
  const query = search.trim().toLocaleLowerCase('pt-BR')
  const filtered = monthEntries.filter(
    (entry) =>
      (!category || entry.category === category) &&
      (!card || (card === 'none' ? !entry.card_id : entry.card_id === card)) &&
      (!owner || entry.owner_id === owner) &&
      (!uncategorized || unclassified(entry)) &&
      `${entry.description} ${entry.owner_name} ${money(entry.amount)} ${(entry.amount / 100).toFixed(2)} ${data!.cards.find((card) => card.id === entry.card_id)?.name ?? ''}`
        .toLocaleLowerCase('pt-BR')
        .includes(query),
  )
  const quote = (text: string) =>
    `"${(/^[=+\-@]/.test(text) ? "'" : '') + text.replace(/"/g, '""')}"`
  const exportCsv = () =>
    download(
      `quitanda-${banca}-${month}.csv`,
      '\uFEFFdata;descricao;valor;categoria;tipo\n' +
        filtered
          .map((entry) =>
            [
              entry.date,
              quote(entry.description),
              ((entry.kind === 'expense' ? -entry.amount : entry.amount) / 100)
                .toFixed(2)
                .replace('.', ','),
              quote(entry.category),
              entry.kind === 'income' ? 'receita' : 'gasto',
            ].join(';'),
          )
          .join('\n'),
      'text/csv;charset=utf-8',
    )
  const monthName = new Date(`${month}-15T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    timeZone: 'UTC',
  })
  return (
    <>
      <PageHeader
        title={type === 'expense' ? 'Gastos' : 'Receitas'}
        subtitle={`${money(total)} em ${monthName}, ${monthEntries.length} ${monthEntries.length === 1 ? 'lançamento' : 'lançamentos'}`}
        actions={
          <>
            <Button onPress={() => (selecting ? stopSelecting() : setSelecting(true))}>
              {selecting ? 'Concluir' : 'Editar'}
            </Button>
            <Button onPress={() => setImporting(true)}>Importar extrato</Button>
            <Button
              variant="primary"
              aria-label={type === 'expense' ? 'Novo gasto' : 'Nova receita'}
              onPress={() => setEntry(type)}
            >
              <span className="spending-new-desktop">
                {type === 'expense' ? 'Novo gasto' : 'Nova receita'}
              </span>
              <span className="spending-new-mobile" aria-hidden="true">
                + Novo
              </span>
            </Button>
          </>
        }
      />
      <div className="spending-page">
        <section className="mobile-spending-summary">
          <header>
            <strong>
              {money(total)} em {monthName}
            </strong>
            <span>
              {data!.settings.budget > 0
                ? `${Math.round((data!.summary.spent / data!.settings.budget) * 100)}%`
                : 'Sem orçamento'}
            </span>
          </header>
          <div className="progress-track">
            <span
              style={{
                width: `${Math.min(100, data!.settings.budget ? (data!.summary.spent / data!.settings.budget) * 100 : 0)}%`,
              }}
            />
          </div>
          <p>
            {data!.settings.budget
              ? data!.summary.spent / data!.settings.budget > data!.summary.monthRatio
                ? 'Gastando mais rápido que o mês'
                : 'Dentro do ritmo do mês'
              : 'Defina seu orçamento em Ajustes'}
          </p>
        </section>
        <div className="mobile-spending-suggestions">
          {filtered.filter(unclassified).map((item) => {
            const suggestion = suggestedCategory(item.description)
            const own = item.owner_id === session!.user.id
            return (
              <div key={item.id}>
                <strong>
                  {item.description}, {money(item.amount)} sem categoria
                </strong>
                {suggestion ? (
                  <div className="mobile-spending-suggestion-action">
                    <span>Parece {categoryLabel(suggestion)}</span>
                    {own && (
                      <Button
                        variant="ghost"
                        isDisabled={acceptingCategory !== null}
                        onPress={() => void acceptCategory(item, suggestion)}
                      >
                        {acceptingCategory === item.id ? 'Salvando…' : 'Aceitar'}
                      </Button>
                    )}
                  </div>
                ) : (
                  own && (
                    <Button variant="ghost" onPress={() => setEditing(item)}>
                      Escolher categoria
                    </Button>
                  )
                )}
              </div>
            )
          })}
        </div>
        <div className="spending-toolbar" aria-label="Filtros de lançamentos">
          <div className="spending-month">
            <button
              aria-label="Mês anterior"
              disabled={month === '1900-01'}
              onClick={() => setMonth(shiftMonth(month, -1))}
            >
              <ChevronLeft size={16} />
            </button>
            <MonthPicker
              value={month}
              onChange={setMonth}
              label="Mês dos lançamentos"
              className="spending-month-trigger"
            >
              {monthLabel(month).replace(/^./, (letter) => letter.toUpperCase())}
            </MonthPicker>
            <button
              aria-label="Próximo mês"
              disabled={month === '2200-12'}
              onClick={() => setMonth(shiftMonth(month, 1))}
            >
              <ChevronRight size={16} />
            </button>
          </div>
          <label className="spending-search">
            <Search size={15} />
            <input
              aria-label="Buscar lançamento"
              placeholder="Buscar gasto, loja ou valor"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
            />
          </label>
          <label className="spending-select">
            <select
              aria-label="Categoria"
              value={category}
              onChange={(event) => setCategory(event.target.value)}
            >
              <option value="">Categoria</option>
              {categories.map((category) => (
                <option key={category} value={category}>
                  {categoryLabel(category)}
                </option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
          <label className="spending-select">
            <select
              aria-label="Cartão"
              value={card}
              onChange={(event) => setCard(event.target.value)}
            >
              <option value="">Cartão</option>
              <option value="none">Sem cartão</option>
              {data!.cards.map((card) => (
                <option key={card.id} value={card.id}>
                  {card.name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
          <label className="spending-select">
            <select
              aria-label="De quem"
              value={owner}
              onChange={(event) => setOwner(event.target.value)}
            >
              <option value="">De quem: todos</option>
              {(banca === 'nossa' ? session!.members : [session!.user]).map((member) => (
                <option key={member.id} value={member.id}>
                  {member.name}
                </option>
              ))}
            </select>
            <ChevronDown size={12} />
          </label>
          <button
            className="spending-uncategorized"
            aria-pressed={uncategorized}
            onClick={() => setUncategorized(!uncategorized)}
          >
            Sem categoria ({monthEntries.filter(unclassified).length})<ChevronDown size={12} />
          </button>
          <MenuTrigger>
            <AriaButton className="spending-more" aria-label="Mais opções de lançamentos">
              <MoreHorizontal size={17} />
            </AriaButton>
            <Popover className="spending-popover" placement="bottom end">
              <Menu
                aria-label="Opções de lançamentos"
                onAction={(key) => {
                  if (key === 'export') exportCsv()
                  else if (key === 'add') setEntry('income')
                  else setType(type === 'expense' ? 'income' : 'expense')
                }}
              >
                <MenuItem id="view">{type === 'expense' ? 'Ver receitas' : 'Ver gastos'}</MenuItem>
                <MenuItem id="add">Adicionar receita</MenuItem>
                <MenuItem id="export" isDisabled={!filtered.length}>
                  Exportar CSV
                </MenuItem>
              </Menu>
            </Popover>
          </MenuTrigger>
        </div>
        <div className="spending-workspace">
          <section className="spending-ledger" aria-label="Lançamentos por dia">
            {!filtered.length ? (
              <Empty
                title={
                  monthEntries.length
                    ? 'Nenhum resultado com esses filtros'
                    : 'Seu mês começa por aqui'
                }
                action={
                  !monthEntries.length && (
                    <Button onPress={() => setEntry(type)}>
                      Registrar primeiro {type === 'expense' ? 'gasto' : 'receita'}
                    </Button>
                  )
                }
              >
                {monthEntries.length
                  ? 'Tente outra busca ou categoria.'
                  : `Registre seus lançamentos de ${monthLabel(month)}.`}
              </Empty>
            ) : (
              <>
                {selecting && (
                  <div
                    className="spending-select-bar"
                    role="toolbar"
                    aria-label="Lançamentos selecionados"
                  >
                    <span>
                      {picked.length
                        ? `${picked.length} selecionado${picked.length > 1 ? 's' : ''}`
                        : 'Toque nos lançamentos para selecionar'}
                    </span>
                    <Button isDisabled={picked.length !== 1} onPress={() => setEditing(picked[0])}>
                      Editar
                    </Button>
                    <Button isDisabled={!deletable.length} onPress={() => setRemove(deletable)}>
                      Excluir
                    </Button>
                  </div>
                )}
                <SpendingLedger
                  entries={filtered}
                  selecting={selecting}
                  selected={selected}
                  onToggle={toggle}
                  onOpen={setEditing}
                />
              </>
            )}
          </section>
          <SpendingLimits onEdit={() => setLimits(true)} />
        </div>
        <div className="mobile-spending-tools">
          <Button onPress={() => setMobileFilters(true)}>Filtros</Button>
          <Button onPress={() => setImporting(true)}>Importar extrato</Button>
          <Button onPress={() => setLimits(true)}>Limites do mês</Button>
        </div>
      </div>
      {mobileFilters && (
        <Modal title="Filtros de gastos" onClose={() => setMobileFilters(false)}>
          <div className="form-stack">
            <Field label="Buscar gasto">
              <input value={search} onChange={(event) => setSearch(event.target.value)} />
            </Field>
            <Field label="Categoria">
              <select value={category} onChange={(event) => setCategory(event.target.value)}>
                <option value="">Todas</option>
                {categories.map((category) => (
                  <option key={category} value={category}>
                    {categoryLabel(category)}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="Cartão">
              <select value={card} onChange={(event) => setCard(event.target.value)}>
                <option value="">Todos os cartões</option>
                <option value="none">Sem cartão</option>
                {data!.cards.map((card) => (
                  <option key={card.id} value={card.id}>
                    {card.name}
                  </option>
                ))}
              </select>
            </Field>
            <Field label="De quem">
              <select value={owner} onChange={(event) => setOwner(event.target.value)}>
                <option value="">Todos</option>
                {(banca === 'nossa' ? session!.members : [session!.user]).map((member) => (
                  <option key={member.id} value={member.id}>
                    {member.name}
                  </option>
                ))}
              </select>
            </Field>
            <MonthField label="Mês" value={month} onChange={setMonth} />
            <label>
              <input
                type="checkbox"
                checked={uncategorized}
                onChange={(event) => setUncategorized(event.target.checked)}
              />{' '}
              Somente sem categoria
            </label>
            <Button variant="primary" onPress={() => setMobileFilters(false)}>
              Ver resultados
            </Button>
          </div>
        </Modal>
      )}
      {editing && (
        <EntryForm entry={editing} kind={editing.kind} onClose={() => setEditing(null)} />
      )}
      {entry && <EntryForm kind={entry} onClose={() => setEntry(null)} />}
      {importing && <ImportForm onClose={closeImport} />}
      {limits && <CategoryLimitsForm onClose={() => setLimits(false)} />}
      {remove && (
        <Modal
          title={
            remove.length > 1 ? `Excluir ${remove.length} lançamentos?` : 'Excluir lançamento?'
          }
          onClose={() => setRemove(null)}
        >
          <AsyncForm
            submitLabel="Excluir"
            onCancel={() => setRemove(null)}
            onSubmit={async () => {
              for (const entry of remove) await mutate(`/entries/${entry.id}`, 'DELETE')
              notify(remove.length > 1 ? 'Lançamentos excluídos.' : 'Lançamento excluído.')
              setRemove(null)
              stopSelecting()
            }}
          >
            <p>
              {remove.length > 1 ? (
                <>
                  Excluir {remove.length} lançamentos, somando{' '}
                  {money(remove.reduce((sum, entry) => sum + entry.amount, 0))}?
                </>
              ) : (
                <>
                  Excluir <strong>{remove[0].description}</strong> de {money(remove[0].amount)}?
                </>
              )}{' '}
              O saldo será recalculado. Se algum pagou uma conta cadastrada, ela voltará a ficar em
              aberto.
              {picked.length > remove.length &&
                ' Lançamentos que vieram do banco não podem ser excluídos e foram mantidos.'}
            </p>
          </AsyncForm>
        </Modal>
      )}
    </>
  )
}
