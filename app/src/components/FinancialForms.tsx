import { value } from '../lib/form'
import { useState } from 'react'
import { categories, type CreditCard, type Entry, type Bill } from '../../shared/types'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { cents, inputMoney, money } from '../lib/money'
import { AsyncForm, Field } from './ui/Forms'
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
          if (entry?.bank_account_id) {
            await mutate(`/entries/${entry.id}/category`, 'PATCH', {
              category: value(form, 'category'),
            })
          } else
            await mutate(entry ? `/entries/${entry.id}` : '/entries', entry ? 'PATCH' : 'POST', {
              kind: value(form, 'kind'),
              description: value(form, 'description'),
              amount: cents(value(form, 'amount')),
              date: value(form, 'date'),
              category: value(form, 'category'),
              card_id: value(form, 'card_id') || null,
            })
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
          <Field label="Data">
            <input
              name="date"
              disabled={!!entry?.bank_account_id}
              type="date"
              required
              defaultValue={entry?.date ?? data!.today}
              min="1900-01-01"
              max={data!.today}
            />
          </Field>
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
      </AsyncForm>
    </Modal>
  )
}
export function BillForm({ onClose, bill }: { onClose: () => void; bill?: Bill }) {
  const { mutate, data, notify } = useApp()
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
        <Field label="Nome da conta">
          <input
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
              name="amount"
              inputMode="decimal"
              defaultValue={bill ? inputMoney(bill.amount) : undefined}
              required
              placeholder="0,00"
            />
          </Field>
          <Field label="Vencimento">
            <input
              name="due_date"
              type="date"
              required
              defaultValue={bill?.due_date ?? data!.today}
              min="1900-01-01"
              max="2200-12-31"
            />
          </Field>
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
