import { value } from '../lib/form'
import { useRef, useState } from 'react'
import { Upload } from 'lucide-react'
import { parseBoleto } from '../../shared/boleto'
import { categories, type CreditCard, type Entry, type Bill } from '../../shared/types'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { cents, inputMoney, money } from '../lib/money'
import { AsyncForm, Field } from './ui/Forms'
import { DateField } from './ui/DateField'
import { Modal } from './ui/Modal'

function ScopeNote() {
  const { banca } = useBanca()
  return (
    <p className="scope-note">
      {banca === 'minha'
        ? 'Só você verá este registro, na Minha banca.'
        : 'Este registro será visível aos integrantes da Nossa banca.'}
    </p>
  )
}
export function EntryForm({
  onClose,
  kind = 'expense',
  entry,
}: {
  onClose: () => void
  kind?: 'income' | 'expense'
  entry?: Entry
}) {
  const { mutate, data, notify } = useApp()
  return (
    <Modal
      title={entry ? 'Editar lançamento' : kind === 'expense' ? 'Novo gasto' : 'Nova receita'}
      onClose={onClose}
    >
      <AsyncForm
        submitLabel="Salvar lançamento"
        onCancel={onClose}
        onSubmit={async (form) => {
          let id = entry?.id
          if (entry?.bank_account_id) {
            await mutate(`/entries/${entry.id}/category`, 'PATCH', {
              category: value(form, 'category'),
            })
          } else {
            const saved = await mutate<{ id?: string }>(
              entry ? `/entries/${entry.id}` : '/entries',
              entry ? 'PATCH' : 'POST',
              {
                kind: value(form, 'kind'),
                description: value(form, 'description'),
                amount: cents(value(form, 'amount')),
                date: value(form, 'date'),
                category: value(form, 'category'),
                card_id: value(form, 'card_id') || null,
              },
            )
            id ??= saved?.id
          }
          const expense = (entry?.bank_account_id ? entry.kind : value(form, 'kind')) === 'expense'
          const oneOff = form.get('one_off') === 'on'
          if (id && expense && oneOff !== Boolean(entry?.one_off))
            await mutate(`/entries/${id}/one-off`, 'PATCH', { one_off: oneOff })
          notify('Lançamento salvo.')
          onClose()
        }}
      >
        <ScopeNote />
        {data!.bankBalance && !entry && (
          <p className="muted text-sm">
            Este registro representa dinheiro fora das contas conectadas. Movimentos dessas contas
            chegam pela sincronização.
          </p>
        )}
        {entry?.bank_account_id && (
          <p className="muted text-sm">
            Dados sincronizados pelo banco. Você pode ajustar a categoria; os demais dados
            acompanham o extrato.
          </p>
        )}
        <Field label="Descrição">
          <input
            name="description"
            disabled={!!entry?.bank_account_id}
            defaultValue={entry?.description}
            required
            maxLength={160}
            autoFocus
            placeholder={kind === 'expense' ? 'Ex.: Compras da semana' : 'Ex.: Salário'}
          />
        </Field>
        <div className="form-grid">
          <Field label="Tipo">
            <select
              name="kind"
              defaultValue={entry?.kind ?? kind}
              disabled={!!entry?.bank_account_id}
            >
              <option value="expense">Gasto</option>
              <option value="income">Receita</option>
            </select>
          </Field>
          <Field label="Valor (R$)">
            <input
              name="amount"
              disabled={!!entry?.bank_account_id}
              inputMode="decimal"
              defaultValue={entry ? inputMoney(entry.amount) : undefined}
              placeholder="0,00"
              required
            />
          </Field>
          <Field label="Categoria">
            <select
              name="category"
              defaultValue={entry?.category ?? (kind === 'income' ? 'Salário' : 'Mercado')}
            >
              {categories.map((category) => (
                <option key={category}>{category}</option>
              ))}
            </select>
          </Field>
          <DateField
            label="Data"
            name="date"
            isDisabled={!!entry?.bank_account_id}
            required
            defaultValue={entry?.date ?? data!.today}
            max={data!.today}
          />
        </div>
        <Field label="Cartão">
          <select
            name="card_id"
            defaultValue={entry?.card_id ?? ''}
            disabled={!!entry?.bank_account_id}
          >
            <option value="">Sem cartão</option>
            {data!.cards.map((card) => (
              <option key={card.id} value={card.id}>
                {card.name}
              </option>
            ))}
          </select>
        </Field>
        {(entry?.kind ?? kind) === 'expense' && (
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" name="one_off" defaultChecked={Boolean(entry?.one_off)} />
            Gasto pontual: conta no mês, mas não no ritmo usado pela projeção
          </label>
        )}
      </AsyncForm>
    </Modal>
  )
}
/** Fills a new bill from a pasted boleto line or a boleto PDF; the person still reviews and saves. */
function BoletoFill({
  today,
  onRead,
}: {
  today: string
  onRead: (boleto: { amount: number | null; dueDate: string | null; payee?: string }) => void
}) {
  const [status, setStatus] = useState<{ ok: boolean; text: string } | null>(null)
  const [reading, setReading] = useState(false)
  const done = (boleto: { amount: number | null; dueDate: string | null; payee?: string }) => {
    onRead(boleto)
    const filled = [
      boleto.amount && 'valor',
      boleto.dueDate && 'vencimento',
      boleto.payee && 'nome',
    ]
      .filter(Boolean)
      .join(', ')
    setStatus({
      ok: true,
      text: boleto.dueDate
        ? `Preenchido pelo boleto: ${filled}. Confira antes de salvar.`
        : `Preenchido pelo boleto: ${filled}. Este tipo de boleto não traz vencimento; informe a data.`,
    })
  }
  return (
    <div className="boleto-fill">
      <Field label="Código do boleto (opcional)">
        <input
          inputMode="numeric"
          placeholder="Cole a linha digitável"
          onChange={(event) => {
            const digits = event.target.value.replace(/\D/g, '')
            if (digits.length < 44) return setStatus(null)
            const boleto = parseBoleto(digits, today)
            if (boleto) done(boleto)
            else
              setStatus({
                ok: false,
                text: 'Código inválido. Confira se copiou todos os números.',
              })
          }}
        />
      </Field>
      <label className="upload-zone boleto-upload">
        <Upload size={20} />
        <strong>{reading ? 'Lendo o boleto…' : 'Ou envie o PDF do boleto'}</strong>
        <span>O arquivo é lido no navegador e não é guardado.</span>
        <input
          type="file"
          aria-label="PDF do boleto"
          accept=".pdf,application/pdf"
          disabled={reading}
          onChange={async (event) => {
            const file = event.target.files?.[0]
            event.target.value = ''
            if (!file) return
            if (file.size > 5 * 1024 * 1024)
              return setStatus({ ok: false, text: 'Use um PDF com até 5 MB.' })
            setReading(true)
            try {
              done(await (await import('../lib/import/pdf')).readPdfBoleto(file, today))
            } catch (error) {
              setStatus({
                ok: false,
                text: error instanceof Error ? error.message : 'Não consegui ler este PDF.',
              })
            } finally {
              setReading(false)
            }
          }}
        />
      </label>
      {status && (
        <p role="status" className={`text-sm ${status.ok ? 'text-ink-green' : 'text-ink-danger'}`}>
          {status.text}
        </p>
      )}
    </div>
  )
}
export function BillForm({ onClose, bill }: { onClose: () => void; bill?: Bill }) {
  const { mutate, data, notify } = useApp()
  const description = useRef<HTMLInputElement>(null)
  const amount = useRef<HTMLInputElement>(null)
  const [dueDate, setDueDate] = useState(bill?.due_date ?? data!.today)
  return (
    <Modal title={bill ? 'Editar conta a pagar' : 'Adicionar conta a pagar'} onClose={onClose}>
      <AsyncForm
        submitLabel="Salvar conta"
        onCancel={onClose}
        onSubmit={async (form) => {
          await mutate(bill ? `/bills/${bill.id}` : '/bills', bill ? 'PATCH' : 'POST', {
            description: value(form, 'description'),
            amount: cents(value(form, 'amount')),
            due_date: value(form, 'due_date'),
            category: value(form, 'category'),
          })
          notify('Conta adicionada.')
          onClose()
        }}
      >
        <ScopeNote />
        {!bill && (
          <BoletoFill
            today={data!.today}
            onRead={(boleto) => {
              if (boleto.amount && amount.current) amount.current.value = inputMoney(boleto.amount)
              if (boleto.dueDate) setDueDate(boleto.dueDate)
              if (boleto.payee && description.current && !description.current.value)
                description.current.value = boleto.payee
            }}
          />
        )}
        <Field label="Nome da conta">
          <input
            ref={description}
            name="description"
            defaultValue={bill?.description}
            required
            maxLength={160}
            autoFocus
            placeholder="Ex.: Internet"
          />
        </Field>
        <div className="form-grid">
          <Field label="Valor (R$)">
            <input
              ref={amount}
              name="amount"
              inputMode="decimal"
              defaultValue={bill ? inputMoney(bill.amount) : undefined}
              required
              placeholder="0,00"
            />
          </Field>
          <DateField
            label="Vencimento"
            name="due_date"
            required
            value={dueDate}
            onChange={setDueDate}
          />
        </div>
        <Field label="Categoria">
          <select name="category" defaultValue={bill?.category ?? 'Moradia'}>
            {categories.map((category) => (
              <option key={category}>{category}</option>
            ))}
          </select>
        </Field>
        <p className="muted text-xs">
          Ao marcar como paga, a conta gera um gasto no saldo da mesma banca. O aplicativo não
          movimenta dinheiro no banco.
        </p>
      </AsyncForm>
    </Modal>
  )
}
export function CardForm({ onClose, card }: { onClose: () => void; card?: CreditCard }) {
  const { mutate, notify } = useApp()
  return (
    <Modal title={card ? 'Editar cartão' : 'Adicionar cartão'} onClose={onClose}>
      <AsyncForm
        onCancel={onClose}
        submitLabel={card ? 'Salvar cartão' : 'Adicionar cartão'}
        onSubmit={async (form) => {
          await mutate(card ? `/cards/${card.id}` : '/cards', card ? 'PATCH' : 'POST', {
            previous_debt: card?.debt,
            name: value(form, 'name'),
            last_four: value(form, 'last_four'),
            credit_limit: cents(value(form, 'credit_limit')),
            debt: cents(value(form, 'debt')),
            monthly_rate: Math.round(Number(value(form, 'monthly_rate').replace(',', '.')) * 100),
            due_day: Number(value(form, 'due_day')),
            closing_day: value(form, 'closing_day') ? Number(value(form, 'closing_day')) : null,
            color: value(form, 'color'),
          })
          notify('Cartão adicionado.')
          onClose()
        }}
      >
        <ScopeNote />
        <Field label="Nome do cartão">
          <input
            name="name"
            defaultValue={card?.name}
            required
            maxLength={80}
            autoFocus
            placeholder="Ex.: Nubank"
          />
        </Field>
        <div className="form-grid">
          <Field label="Últimos quatro dígitos (opcional)">
            <input
              name="last_four"
              defaultValue={card?.last_four}
              inputMode="numeric"
              maxLength={4}
              pattern="[0-9]{4}"
              placeholder="1234"
            />
          </Field>
          <Field label="Dia de vencimento">
            <input
              name="due_day"
              type="number"
              min={1}
              max={31}
              defaultValue={card?.due_day ?? 10}
              required
            />
          </Field>
          <Field
            label="Dia de fechamento (opcional)"
            hint="Compras depois dele entram na fatura seguinte."
          >
            <input
              name="closing_day"
              type="number"
              min={1}
              max={31}
              defaultValue={card?.closing_day ?? ''}
            />
          </Field>
          <Field label="Limite total (R$)">
            <input
              name="credit_limit"
              inputMode="decimal"
              required
              defaultValue={card ? inputMoney(card.credit_limit) : '0,00'}
            />
          </Field>
          <Field label="Saldo devedor atual (R$)">
            <input
              name="debt"
              inputMode="decimal"
              required
              defaultValue={card ? inputMoney(card.debt) : '0,00'}
            />
          </Field>
          <Field label="Taxa mensal (%)" hint="Use a taxa do seu contrato para simular.">
            <input
              name="monthly_rate"
              inputMode="decimal"
              required
              defaultValue={card ? String(card.monthly_rate / 100).replace('.', ',') : '0'}
            />
          </Field>
          <Field label="Cor do cartão">
            <select name="color" defaultValue={card?.color ?? '#2e7d4f'}>
              <option value="#2e7d4f">Verde</option>
              <option value="#7c3cb5">Roxo</option>
              <option value="#d9661f">Laranja</option>
              <option value="#285b99">Azul</option>
              <option value="#444b40">Grafite</option>
            </select>
          </Field>
        </div>
        <p className="muted text-xs">
          Atualizar o saldo devedor ajusta a simulação, sem criar um gasto. Para pagamentos já
          realizados, use Registrar pagamento. Nunca informe número completo, código de segurança ou
          senha.
        </p>
      </AsyncForm>
    </Modal>
  )
}
export function CardPayment({
  card,
  onClose,
  suggestedAmount,
}: {
  card: CreditCard
  onClose: () => void
  suggestedAmount?: number
}) {
  const { mutate, notify } = useApp()
  const [requestKey] = useState(() => crypto.randomUUID())
  return (
    <Modal title={`Registrar pagamento · ${card.name}`} onClose={onClose}>
      <AsyncForm
        submitLabel="Confirmar pagamento"
        onCancel={onClose}
        onSubmit={async (form) => {
          await mutate(`/cards/${card.id}/pay`, 'POST', {
            amount: cents(value(form, 'amount')),
            request_key: requestKey,
          })
          notify('Pagamento registrado e saldo devedor atualizado.')
          onClose()
        }}
      >
        <p>
          Saldo devedor registrado: <strong>{money(card.debt)}</strong>
        </p>
        <Field label="Valor já pago no banco (R$)">
          <input
            name="amount"
            inputMode="decimal"
            required
            autoFocus
            defaultValue={inputMoney(suggestedAmount ?? card.debt)}
          />
        </Field>
        <p className="muted text-sm">
          O registro reduz a dívida e cria uma despesa nesta banca. Não realiza o pagamento no
          banco.
        </p>
      </AsyncForm>
    </Modal>
  )
}
export function BudgetForm({ onClose }: { onClose: () => void }) {
  const { data, mutate, notify } = useApp()
  const settings = data!.settings
  return (
    <Modal title="Ajustar orçamento" onClose={onClose}>
      <AsyncForm
        onCancel={onClose}
        submitLabel="Atualizar orçamento"
        onSubmit={async (form) => {
          await mutate('/settings', 'PATCH', {
            budget: cents(value(form, 'budget')),
            debt_budget: cents(value(form, 'debt_budget')),
            opening_balance: data!.bankBalance
              ? settings.opening_balance
              : cents(value(form, 'opening_balance')),
            manual_opening_balance: data!.bankBalance
              ? cents(value(form, 'opening_balance'))
              : (settings.manual_opening_balance ?? 0),
            monthly_income: cents(value(form, 'monthly_income')),
            strategy: value(form, 'strategy'),
          })
          notify('Orçamento atualizado.')
          onClose()
        }}
      >
        <ScopeNote />
        <Field
          label={
            data!.bankBalance
              ? 'Saldo inicial fora das contas conectadas (R$)'
              : 'Saldo inicial (R$)'
          }
          hint={
            data!.bankBalance
              ? 'O saldo recebido do banco já inclui seus lançamentos. Informe aqui somente a base de dinheiro fora dessas contas. O último saldo sincronizado é preservado após desconectar.'
              : 'Saldo antes dos lançamentos cadastrados, somente desta banca. Valores compartilhados não são somados automaticamente aos pessoais.'
          }
        >
          <input
            name="opening_balance"
            inputMode="decimal"
            required
            defaultValue={inputMoney(
              data!.bankBalance ? (settings.manual_opening_balance ?? 0) : settings.opening_balance,
            )}
          />
        </Field>
        <Field
          label="Receita mensal prevista (R$)"
          hint="Usada na projeção. Para entrar no saldo, registre a receita recebida."
        >
          <input
            name="monthly_income"
            inputMode="decimal"
            required
            defaultValue={inputMoney(settings.monthly_income)}
          />
        </Field>
        <div className="form-grid">
          <Field label="Orçamento de gastos por mês (R$)">
            <input
              name="budget"
              inputMode="decimal"
              required
              defaultValue={inputMoney(settings.budget)}
            />
          </Field>
          <Field label="Reserva mensal para dívidas (R$)">
            <input
              name="debt_budget"
              inputMode="decimal"
              required
              defaultValue={inputMoney(settings.debt_budget)}
            />
          </Field>
        </div>
        <Field label="Estratégia de quitação">
          <select name="strategy" defaultValue={settings.strategy}>
            <option value="avalanche">Maiores taxas primeiro</option>
            <option value="snowball">Menores dívidas primeiro</option>
          </select>
        </Field>
        <p className="muted text-xs">
          O orçamento de gastos é separado da reserva para dívidas. A projeção mantém esses valores
          e as taxas constantes.
        </p>
      </AsyncForm>
    </Modal>
  )
}
