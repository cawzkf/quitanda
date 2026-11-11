import { useState } from 'react'
import { ExternalLink, Eye, EyeOff, Pencil, ShoppingBag, Trash2 } from 'lucide-react'
import type { Wish } from '../../shared/types'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Modal } from '../components/ui/Modal'
import { AsyncForm, Field } from '../components/ui/Forms'
import { DateField } from '../components/ui/DateField'
import { cents, inputMoney, money } from '../lib/money'
import { value } from '../lib/form'
import { evaluateWish, type WishVerdict } from '../../shared/projection'
import { cashOrInstallments } from '../../shared/rates'

const monthName = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
const dayLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })

const statusLabel: Record<WishVerdict['status'], string> = {
  fits: 'Cabe',
  tight: 'Cabe, mas aperta',
  no: 'Não cabe ainda',
}

export default function Wishes() {
  const { data, mutate, notify } = useApp()
  const { banca } = useBanca()
  const [editing, setEditing] = useState<Wish | 'new' | null>(null)
  const [removing, setRemoving] = useState<Wish | null>(null)
  const wishes = data!.wishes
  const total = wishes.reduce((sum, wish) => sum + wish.price, 0)
  return (
    <>
      <PageHeader
        title="Desejos"
        subtitle={
          wishes.length
            ? `${wishes.length} ${wishes.length === 1 ? 'desejo' : 'desejos'}, ${money(total)} no total.`
            : 'Planeje uma compra e veja se ela cabe antes de fechar.'
        }
        actions={
          <Button variant="primary" onPress={() => setEditing('new')}>
            Novo desejo
          </Button>
        }
      />
      {!wishes.length ? (
        <section className="prototype-panel prototype-empty">
          <Empty
            title="Nenhum desejo por aqui ainda"
            action={
              <Button variant="primary" onPress={() => setEditing('new')}>
                Adicionar primeiro desejo
              </Button>
            }
          >
            Cadastre o que você quer comprar, o preço e como vai pagar. A Quitanda mostra se cabe no
            limite do cartão e no seu orçamento dos próximos meses.
          </Empty>
        </section>
      ) : (
        <div className="wish-grid">
          {wishes.map((wish) => (
            <WishCard
              key={wish.id}
              wish={wish}
              onEdit={() => setEditing(wish)}
              onRemove={() => setRemoving(wish)}
              onToggle={async () => {
                await mutate(`/wishes/${wish.id}`, 'PATCH', {
                  ...wish,
                  simulate: !wish.simulate,
                })
                notify(
                  wish.simulate
                    ? 'Desejo retirado da projeção.'
                    : 'Desejo incluído na projeção. Veja em Projeção.',
                )
              }}
              onBought={async () => {
                await mutate(`/wishes/${wish.id}/bought`, 'POST')
                notify('Boa! A compra real vai chegar pela conexão do banco.')
              }}
            />
          ))}
        </div>
      )}
      {editing && (
        <WishForm
          wish={editing === 'new' ? undefined : editing}
          shared={banca === 'nossa'}
          onClose={() => setEditing(null)}
        />
      )}
      {removing && (
        <Modal title={`Excluir ${removing.name}?`} onClose={() => setRemoving(null)}>
          <AsyncForm
            submitLabel="Excluir desejo"
            onCancel={() => setRemoving(null)}
            onSubmit={async () => {
              await mutate(`/wishes/${removing.id}`, 'DELETE')
              notify('Desejo excluído.')
              setRemoving(null)
            }}
          >
            <p>O desejo sai da lista e da projeção.</p>
          </AsyncForm>
        </Modal>
      )}
    </>
  )
}

function WishCard({
  wish,
  onEdit,
  onRemove,
  onToggle,
  onBought,
}: {
  wish: Wish
  onEdit: () => void
  onRemove: () => void
  onToggle: () => Promise<void>
  onBought: () => Promise<void>
}) {
  const { data, session, mutate, notify } = useApp()
  const [busy, setBusy] = useState(false)
  const toggleHidden = async () => {
    try {
      await mutate(`/wishes/${wish.id}/hidden`, 'PATCH', { hidden: !wish.hidden })
      notify(
        wish.hidden ? `${wish.name} aparece na Nossa banca.` : `${wish.name} fica só com você.`,
      )
    } catch (error) {
      notify((error as Error).message)
    }
  }
  const verdict = evaluateWish(data!, wish)
  const card = data!.cards.find((item) => item.id === wish.card_id)
  const own = wish.owner_id === session!.user.id
  const [year, month] = wish.target_date.split('-').map(Number)
  const [nowYear, nowMonth] = data!.month.split('-').map(Number)
  const monthsUntil = (year - nowYear) * 12 + month - nowMonth
  const run = (action: () => Promise<void>) => async () => {
    setBusy(true)
    try {
      await action()
    } finally {
      setBusy(false)
    }
  }
  const paying =
    wish.installments > 1
      ? `${wish.installments}x de ${money(verdict.installment)} ${wish.monthly_rate ? `a ${(wish.monthly_rate / 100).toLocaleString('pt-BR')}% ao mês` : 'sem juros'}`
      : 'à vista'
  return (
    <section className="prototype-panel wish-card" data-status={verdict.status}>
      <header>
        <span className="wish-icon" aria-hidden="true">
          <ShoppingBag size={20} strokeWidth={1.7} />
        </span>
        <div>
          <h2>{wish.name}</h2>
          <p>
            {money(wish.price)} {paying}
            {card ? ` no ${card.name}` : wish.installments > 1 ? '' : ' (Pix ou débito)'}
          </p>
          <small>
            Comprar em {dayLabel(wish.target_date)}
            {data!.scope === 'nossa' &&
              ` · ${own ? 'Seu' : `De ${wish.owner_name}`}${wish.space_id ? '' : ', da banca pessoal'}`}
          </small>
        </div>
        <div className="wish-badges">
          {own && session!.space && !wish.space_id && (
            <button
              className="wish-visibility"
              disabled={busy}
              onClick={run(toggleHidden)}
              aria-pressed={!wish.hidden}
              title={
                wish.hidden
                  ? 'Só você vê. Toque para mostrar na Nossa banca.'
                  : 'Aparece na Nossa banca. Toque para esconder.'
              }
              aria-label={
                wish.hidden
                  ? `Mostrar ${wish.name} na Nossa banca`
                  : `Esconder ${wish.name} da Nossa banca`
              }
            >
              {wish.hidden ? (
                <EyeOff size={14} aria-hidden="true" />
              ) : (
                <Eye size={14} aria-hidden="true" />
              )}
            </button>
          )}
          <span className="wish-status">{statusLabel[verdict.status]}</span>
        </div>
      </header>
      <ul className="wish-checks">
        {verdict.limit && (
          <li data-ok={verdict.limit.gap === 0}>
            <strong>Limite do cartão</strong>
            <span>
              {verdict.limit.gap === 0
                ? `Cabe: ${money(verdict.limit.available)} livres.`
                : `Faltam ${money(verdict.limit.gap)} de limite (${money(Math.max(0, verdict.limit.available))} livres). Peça aumento ou pague parte à vista.`}
            </span>
          </li>
        )}
        {wish.installments > 1 && (
          <li data-ok={verdict.installment <= verdict.surplus}>
            <strong>Parcela</strong>
            <span>
              {money(verdict.installment)} por mês, de uma sobra prevista de{' '}
              {money(verdict.surplus)}.
              {verdict.total > wish.price && ` ${money(verdict.total - wish.price)} de juros.`}
            </span>
          </li>
        )}
        {wish.installments > 1 && wish.cash_price ? (
          <HiddenInterest
            cashPrice={wish.cash_price}
            installment={verdict.installment}
            count={wish.installments}
          />
        ) : null}
        <li data-ok={verdict.tightest.balance >= 0}>
          <strong>Mês mais apertado</strong>
          <span>
            {monthName(verdict.tightest.month)}, com {money(verdict.tightest.balance)} na conta.
            {verdict.deficit < 0 &&
              verdict.tightest.balance < 0 &&
              ` Sem este desejo, ${monthName(data!.month)} já fecha em ${money(verdict.deficit)}; o aperto não vem dele.`}
          </span>
        </li>
        {!card && wish.installments <= 1 && (
          <li data-ok={verdict.monthsToSave !== null && verdict.monthsToSave <= monthsUntil}>
            <strong>Dinheiro</strong>
            <span>
              {verdict.monthsToSave === 0
                ? 'Você já tem o valor na conta.'
                : verdict.monthsToSave
                  ? `Dá para juntar em ${verdict.monthsToSave} ${verdict.monthsToSave === 1 ? 'mês' : 'meses'}${verdict.monthsToSave > monthsUntil ? ', depois da data planejada' : ''}.`
                  : 'Com a sobra prevista, não junta em 12 meses.'}
            </span>
          </li>
        )}
      </ul>
      {wish.note && <p className="wish-note">{wish.note}</p>}
      <footer>
        {wish.link && (
          <a href={wish.link} target="_blank" rel="noreferrer noopener">
            <ExternalLink size={14} /> Ver oferta
          </a>
        )}
        {own && (
          <>
            <Button onPress={run(onToggle)} isDisabled={busy}>
              {wish.simulate ? 'Tirar da projeção' : 'Simular na projeção'}
            </Button>
            <Button variant="primary" onPress={run(onBought)} isDisabled={busy}>
              Comprei
            </Button>
            <Button variant="ghost" onPress={onEdit} aria-label={`Editar ${wish.name}`}>
              <Pencil size={14} />
            </Button>
            <Button variant="ghost" onPress={onRemove} aria-label={`Excluir ${wish.name}`}>
              <Trash2 size={14} />
            </Button>
          </>
        )}
      </footer>
    </section>
  )
}

function WishForm({
  wish,
  shared,
  onClose,
}: {
  wish?: Wish
  shared: boolean
  onClose: () => void
}) {
  const { data, mutate, notify } = useApp()
  const [split, setSplit] = useState((wish?.installments ?? 1) > 1)
  return (
    <Modal title={wish ? 'Editar desejo' : 'Novo desejo'} onClose={onClose}>
      <AsyncForm
        submitLabel={wish ? 'Salvar desejo' : 'Adicionar desejo'}
        onCancel={onClose}
        onSubmit={async (form) => {
          const rate = value(form, 'monthly_rate')
          const cash = value(form, 'cash_price')
          await mutate(wish ? `/wishes/${wish.id}` : '/wishes', wish ? 'PATCH' : 'POST', {
            name: value(form, 'name'),
            price: cents(value(form, 'price')),
            installments: split ? Number(value(form, 'installments')) : 1,
            monthly_rate: split && rate ? cents(rate) : 0,
            cash_price: split && cash ? cents(cash) : null,
            card_id: value(form, 'card_id') || null,
            target_date: value(form, 'target_date'),
            link: value(form, 'link'),
            note: value(form, 'note'),
            simulate: !!wish?.simulate,
          })
          notify(wish ? 'Desejo atualizado.' : 'Desejo adicionado.')
          onClose()
        }}
      >
        <p className="scope-note">
          {shared
            ? 'Este desejo será visível aos integrantes da Nossa banca.'
            : 'Só você verá este desejo, na Minha banca.'}
        </p>
        <Field label="O que você quer comprar">
          <input
            name="name"
            defaultValue={wish?.name}
            required
            maxLength={120}
            autoFocus
            placeholder="Ex.: PS5"
          />
        </Field>
        <div className="form-grid">
          <Field label="Preço (R$)">
            <input
              name="price"
              inputMode="decimal"
              required
              defaultValue={wish ? inputMoney(wish.price) : undefined}
              placeholder="0,00"
            />
          </Field>
          <DateField
            label="Quando quer comprar"
            name="target_date"
            required
            defaultValue={wish?.target_date ?? data!.today}
          />
        </div>
        <Field label="Como vai pagar">
          <select
            value={split ? 'split' : 'once'}
            onChange={(e) => setSplit(e.target.value === 'split')}
          >
            <option value="once">À vista</option>
            <option value="split">Parcelado</option>
          </select>
        </Field>
        {split && (
          <div className="form-grid">
            <Field label="Parcelas">
              <input
                name="installments"
                type="number"
                min={2}
                max={48}
                required
                defaultValue={wish && wish.installments > 1 ? wish.installments : 10}
              />
            </Field>
            <Field label="Juros (% ao mês)">
              <input
                name="monthly_rate"
                inputMode="decimal"
                placeholder="0 se for sem juros"
                defaultValue={wish?.monthly_rate ? inputMoney(wish.monthly_rate) : undefined}
              />
            </Field>
            <Field
              label="Preço à vista (R$, opcional)"
              hint="Com ele, a Quitanda mostra os juros escondidos no parcelamento."
            >
              <input
                name="cash_price"
                inputMode="decimal"
                placeholder="Ex.: 2.700,00"
                defaultValue={wish?.cash_price ? inputMoney(wish.cash_price) : undefined}
              />
            </Field>
          </div>
        )}
        <Field label="Cartão">
          <select name="card_id" defaultValue={wish?.card_id ?? data!.cards[0]?.id ?? ''}>
            <option value="">Sem cartão (Pix ou débito)</option>
            {data!.cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Link da oferta (opcional)">
          <input
            name="link"
            type="url"
            maxLength={500}
            defaultValue={wish?.link}
            placeholder="https://"
          />
        </Field>
        <Field label="Nota (opcional)">
          <input
            name="note"
            maxLength={300}
            defaultValue={wish?.note}
            placeholder="Ex.: entregar na casa da mãe do Pedro"
          />
        </Field>
      </AsyncForm>
    </Modal>
  )
}

const percent = (rate: number) =>
  `${(rate * 100).toLocaleString('pt-BR', { minimumFractionDigits: 1, maximumFractionDigits: 2 })}%`

/** Interest hidden in an installment offer compared with the cash price, and when splitting pays off. */
function HiddenInterest({
  cashPrice,
  installment,
  count,
}: {
  cashPrice: number
  installment: number
  count: number
}) {
  const result = cashOrInstallments(cashPrice, installment, count)
  if (!result.savings)
    return (
      <li data-ok>
        <strong>À vista ou parcelado</strong>
        <span>
          Sem desconto à vista: parcelar não custa nada a mais, e o dinheiro fica rendendo com você.
        </span>
      </li>
    )
  return (
    <li data-ok={false}>
      <strong>Juros escondidos</strong>
      <span>
        Contra {money(cashPrice)} à vista, as {count} parcelas embutem {percent(result.monthlyRate)}{' '}
        ao mês ({percent(result.yearlyRate)} ao ano). À vista você economiza {money(result.savings)}
        . Parcelar só compensa se o seu dinheiro guardado render mais que{' '}
        {percent(result.monthlyRate)} ao mês.
      </span>
    </li>
  )
}
