import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { ChevronLeft, ChevronRight, CircleAlert, Pencil, Trash2 } from 'lucide-react'
import type { CreditCard } from '../../shared/types'
import { PageHeader } from '../app/AppShell'
import { useApp } from '../state/useApp'
import { Button } from '../components/ui/Button'
import { Empty } from '../components/ui/Empty'
import { Modal } from '../components/ui/Modal'
import { AsyncForm, Field } from '../components/ui/Forms'
import { CardForm, CardPayment } from '../components/FinancialForms'
import { ImportForm } from '../components/ImportForm'
import { CardBills } from '../components/CardBills'
import { cents, money } from '../lib/money'

/** Bank-linked cards keep the whole used limit as debt; the current bill is the first one. */
const currentBill = (card: CreditCard) => card.bills?.[0]?.amount ?? card.debt

export default function Cards() {
  const navigate = useNavigate()
  const { data, session, mutate, notify } = useApp()
  const [add, setAdd] = useState(false)
  const [editing, setEditing] = useState<CreditCard | null>(null)
  const [payment, setPayment] = useState<{ card: CreditCard; amount?: number } | null>(null)
  const [remove, setRemove] = useState<CreditCard | null>(null)
  const [selected, setSelected] = useState<string | null>(null)
  const [importing, setImporting] = useState(false)
  const cards = data!.cards
  const card = cards.find((card) => card.id === selected) ?? cards[0]
  const total = cards.reduce((sum, card) => sum + currentBill(card), 0)
  const attention = cards.filter((card) => card.monthly_rate > 0 && card.debt > 0).length
  const actions = card && {
    card,
    onEdit: () => setEditing(card),
    onRemove: () => setRemove(card),
    onPayment: (amount?: number) => setPayment({ card, amount }),
  }
  return (
    <>
      <PageHeader
        title="Cartões"
        subtitle={`${cards.length} ${cards.length === 1 ? 'cartão' : 'cartões'}, ${money(total)} em faturas abertas.${attention ? ` ${attention} precisa(m) de atenção.` : ''}`}
        actions={
          <>
            <Button onPress={() => navigate('/ajustes?conectar=1')}>Conectar banco</Button>
            <Button onPress={() => setImporting(true)}>Importar extrato</Button>
            <Button onPress={() => setAdd(true)}>Adicionar cartão</Button>
          </>
        }
      />
      {!cards.length ? (
        <section className="prototype-panel prototype-empty">
          <Empty
            title="Nenhum cartão por aqui ainda"
            action={
              <Button variant="primary" onPress={() => setAdd(true)}>
                Adicionar primeiro cartão
              </Button>
            }
          >
            Adicione um cartão para acompanhar as faturas e montar seu plano.
          </Empty>
        </section>
      ) : (
        <div className="prototype-cards-grid" data-detail={selected !== null}>
          <nav className="card-selector" aria-label="Seus cartões">
            {cards.map((item) => (
              <button
                key={item.id}
                aria-pressed={card.id === item.id}
                onClick={() => setSelected(item.id)}
              >
                <span className="card-miniature" style={{ backgroundColor: item.color }} />
                <span>
                  <strong>{item.name}</strong>
                  <small>
                    {item.space_id
                      ? `Compartilhado por ${item.owner_name.split(' ')[0]}`
                      : 'Conta pessoal'}
                  </small>
                  <small
                    className={item.monthly_rate > 0 && item.debt > 0 ? 'text-ink-danger' : ''}
                  >
                    Vence dia {item.due_day}
                    {item.debt
                      ? ` · ${(item.monthly_rate / 100).toLocaleString('pt-BR')}% ao mês`
                      : ' · em dia'}
                  </small>
                </span>
                <strong>{money(currentBill(item))}</strong>
                <ChevronRight className="card-list-chevron" size={18} />
              </button>
            ))}
            <button className="card-add-link" onClick={() => setAdd(true)}>
              + Adicionar cartão
            </button>
          </nav>
          <div className="card-detail-view">
            <button className="mobile-card-back" onClick={() => setSelected(null)}>
              <ChevronLeft size={20} />
              Cartões
            </button>
            <CardDetail key={card.id} part="summary" {...actions} />
            <div className="card-pay-inline">
              <CardDetail key={card.id} part="pay" {...actions} />
            </div>
          </div>
          <div className="card-pay-side">
            <CardDetail key={card.id} part="pay" {...actions} />
          </div>
        </div>
      )}
      {editing && <CardForm card={editing} onClose={() => setEditing(null)} />}
      {add && <CardForm onClose={() => setAdd(false)} />}
      {payment && (
        <CardPayment
          card={payment.card}
          suggestedAmount={payment.amount}
          onClose={() => setPayment(null)}
        />
      )}
      {importing && <ImportForm onClose={() => setImporting(false)} />}
      {remove && (
        <Modal title={`Excluir ${remove.name}?`} onClose={() => setRemove(null)}>
          <AsyncForm
            submitLabel="Excluir cartão"
            onCancel={() => setRemove(null)}
            onSubmit={async () => {
              await mutate(`/cards/${remove.id}`, 'DELETE')
              notify('Cartão excluído. Os gastos continuam no histórico.')
              setRemove(null)
            }}
          >
            <p>
              O cartão sairá desta banca e das simulações. Os pagamentos registrados continuam no
              histórico de gastos.
            </p>
          </AsyncForm>
        </Modal>
      )}
      {card && card.owner_id !== session!.user.id && (
        <p className="sr-only">Somente o titular pode alterar este cartão.</p>
      )}
    </>
  )
}

/** "summary" is the card and its bills; "pay" is how to pay, shown beside the card list on wide screens. */
function CardDetail({
  card,
  part,
  onEdit,
  onRemove,
  onPayment,
}: {
  card: CreditCard
  part: 'summary' | 'pay'
  onEdit: () => void
  onRemove: () => void
  onPayment: (amount?: number) => void
}) {
  const { data, session } = useApp()
  const [choice, setChoice] = useState<'full' | 'installments' | 'minimum'>('full')
  const [count, setCount] = useState(6)
  const [rate, setRate] = useState(card.monthly_rate)
  const [minimum, setMinimum] = useState(0)
  const [confirm, setConfirm] = useState(false)
  const own = card.owner_id === session!.user.id
  const linked = !!card.bank_account_id
  const bill = currentBill(card)
  const monthlyRate = rate / 10000
  const installment = monthlyRate
    ? Math.round((bill * monthlyRate) / (1 - Math.pow(1 + monthlyRate, -count)))
    : Math.ceil(bill / count)
  const total = installment * count
  const usage = card.credit_limit ? Math.round((card.debt / card.credit_limit) * 100) : 0
  const billMonth = card.bills?.[0]?.month ?? data!.month
  const due = new Date(
    `${billMonth}-${String(Math.min(card.due_day, new Date(Number(billMonth.slice(0, 4)), Number(billMonth.slice(5)), 0).getDate())).padStart(2, '0')}T12:00:00Z`,
  )
  if (part === 'summary')
    return (
      <section className="prototype-panel card-detail-panel">
        <header className="card-detail-header">
          <div className="card-face" style={{ backgroundColor: card.color }}>
            <strong>{card.name}</strong>
            <span>•••• {card.last_four || '••••'}</span>
          </div>
          <div className="mobile-card-heading">
            <h1>{card.name}</h1>
            <p>
              Fatura de {money(bill)}, vence {String(card.due_day).padStart(2, '0')}/
              {billMonth.slice(5)}
            </p>
          </div>
          <dl>
            <div>
              <dt>Fatura</dt>
              <dd>{money(bill)}</dd>
              {linked && card.debt > bill && <small>{money(card.debt)} no total</small>}
            </div>
            <div>
              <dt>Vence</dt>
              <dd>
                {due.toLocaleDateString('pt-BR', {
                  day: 'numeric',
                  month: 'long',
                  timeZone: 'UTC',
                })}
              </dd>
              <small>dia {card.due_day}</small>
            </div>
            <div>
              <dt>Limite usado</dt>
              <dd>{usage}%</dd>
              <small>de {money(card.credit_limit)}</small>
            </div>
          </dl>
        </header>
        {own && (
          <div className="card-detail-tools">
            <Button variant="ghost" onPress={onEdit}>
              <Pencil size={14} />
              Editar cartão
            </Button>
            <Button variant="ghost" onPress={onRemove}>
              <Trash2 size={14} />
              Excluir cartão
            </Button>
          </div>
        )}
        {card.debt > 0 && card.monthly_rate > 0 && (
          <p className="card-rate-alert">
            <CircleAlert size={18} />
            <span>
              Saldo devedor com taxa cadastrada de{' '}
              {(card.monthly_rate / 100).toLocaleString('pt-BR')}% ao mês.
            </span>
          </p>
        )}
        {card.bills?.length ? (
          <CardBills
            bills={card.bills}
            dueDay={card.due_day}
            limit={card.credit_limit}
            debt={card.debt}
          />
        ) : null}
      </section>
    )
  return (
    <section className="prototype-panel card-detail-panel card-pay-panel">
      <h2>Como pagar esta fatura?</h2>
      <div className="card-payment-options" role="group" aria-label="Como pagar esta fatura">
        <button
          className="card-payment-choice"
          aria-pressed={choice === 'full'}
          onClick={() => setChoice('full')}
        >
          <span className="prototype-radio" />
          <span>
            <strong>{bill >= card.debt ? 'Pagar o total' : 'Pagar a fatura'}</strong>
            <small>
              {bill >= card.debt
                ? 'Encerra o saldo devedor registrado'
                : `Restam ${money(card.debt - bill)} em faturas futuras`}
            </small>
          </span>
          <span className="card-option-value">
            <strong>{money(bill)}</strong>
            <small>{bill >= card.debt ? 'sem juros futuros' : 'sem juros nesta fatura'}</small>
          </span>
        </button>
        <div
          className={`card-payment-choice card-installments ${choice === 'installments' ? 'selected' : ''}`}
        >
          <button
            aria-pressed={choice === 'installments'}
            onClick={() => setChoice('installments')}
          >
            <span className="prototype-radio" />
            <span>
              <strong>
                Parcelar em {count}x de {money(installment)}
              </strong>
              <small>Simulação a {(rate / 100).toLocaleString('pt-BR')}% ao mês</small>
            </span>
            <span className="card-option-value">
              <strong>{money(total)}</strong>
              <small>{money(total - bill)} de juros</small>
            </span>
          </button>
          {choice === 'installments' && (
            <div className="card-installment-inputs">
              <div>
                <span>Em quantas vezes:</span>
                <div className="segmented">
                  {[3, 6, 10, 12].map((value) => (
                    <button
                      key={value}
                      aria-pressed={count === value}
                      onClick={() => setCount(value)}
                    >
                      {value}x
                    </button>
                  ))}
                </div>
              </div>
              <details>
                <summary>Taxa oferecida pelo banco</summary>
                <Field label="Taxa do parcelamento (% ao mês)">
                  <input
                    inputMode="decimal"
                    defaultValue={(rate / 100).toFixed(2).replace('.', ',')}
                    onBlur={(event) => {
                      try {
                        const value = cents(event.target.value)
                        if (value >= 0 && value <= 10000) setRate(value)
                      } catch {
                        /* Keeps the last valid rate. */
                      }
                    }}
                  />
                </Field>
              </details>
            </div>
          )}
        </div>
        <div className={`card-payment-choice ${choice === 'minimum' ? 'selected' : ''}`}>
          <button
            className="card-minimum-button"
            aria-pressed={choice === 'minimum'}
            onClick={() => setChoice('minimum')}
          >
            <span className="prototype-radio" />
            <span>
              <strong>
                Pagar só o mínimo <em>Evitar</em>
              </strong>
              <small>O saldo restante continua sujeito a juros</small>
            </span>
            {minimum > 0 && <strong>{money(minimum)}</strong>}
          </button>
          {choice === 'minimum' && (
            <Field label="Mínimo informado na fatura (R$)">
              <input
                inputMode="decimal"
                placeholder="Confira no banco"
                onBlur={(event) => {
                  try {
                    const value = cents(event.target.value)
                    if (value > 0 && value <= bill) setMinimum(value)
                  } catch {
                    setMinimum(0)
                  }
                }}
              />
            </Field>
          )}
        </div>
      </div>
      <footer className="card-detail-footer">
        <p>
          {choice === 'installments'
            ? 'Confira a taxa e as condições no app do banco antes de contratar.'
            : linked
              ? 'Os pagamentos chegam pela conexão do banco.'
              : 'Registre aqui somente pagamentos já realizados no banco.'}
        </p>
        <Link to="/gastos">Ver lançamentos</Link>
        {own && !(linked && choice !== 'installments') && (
          <Button
            variant="primary"
            isDisabled={!bill || (choice === 'minimum' && !minimum)}
            onPress={() =>
              choice === 'installments'
                ? setConfirm(true)
                : onPayment(choice === 'minimum' ? minimum : undefined)
            }
          >
            {choice === 'installments' ? 'Usar parcelamento no plano' : 'Registrar pagamento'}
          </Button>
        )}
      </footer>
      {confirm && (
        <Modal title={`Já parcelou no app do ${card.name}?`} onClose={() => setConfirm(false)}>
          <p className="muted mb-5">
            Esta é uma simulação. A contratação acontece no banco. Depois de contratar, informe o
            saldo devedor e a taxa reais em Editar cartão para recalcular o plano com sua reserva
            mensal.
          </p>
          <div className="form-actions">
            <Button onPress={() => setConfirm(false)}>Ainda não</Button>
            <Button
              variant="primary"
              onPress={() => {
                setConfirm(false)
                onEdit()
              }}
            >
              Já parcelei, atualizar cartão
            </Button>
          </div>
        </Modal>
      )}
    </section>
  )
}
