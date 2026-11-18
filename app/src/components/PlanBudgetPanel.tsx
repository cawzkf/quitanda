import { useState } from 'react'
import { debtPlan, followsBills } from '../../shared/finance'
import { useApp } from '../state/useApp'
import { cents, money, monthLabel, inputMoney } from '../lib/money'
import { Modal } from './ui/Modal'
import { AsyncForm, Field } from './ui/Forms'

export function PlanBudgetPanel({ onClose }: { onClose: () => void }) {
  const { data, mutate, notify } = useApp()
  const [budget, setBudget] = useState(data!.settings.debt_budget)
  const plan = debtPlan(data!.cards, { ...data!.settings, debt_budget: budget }, data!.month)
  const bills = followsBills(data!.settings)
  const nextPayment = bills ? (plan.months[0]?.payment ?? 0) : budget
  const change = budget - data!.settings.debt_budget
  const maximum = Math.max(50000, data!.settings.monthly_income, data!.settings.debt_budget * 2)
  return (
    <Modal title="Quanto dá por mês?" onClose={onClose} panel>
      <AsyncForm
        onCancel={onClose}
        submitLabel={`Salvar ${money(budget)}`}
        onSubmit={async () => {
          await mutate('/settings', 'PATCH', { ...data!.settings, debt_budget: budget })
          notify('Orçamento do plano atualizado.')
          onClose()
        }}
      >
        <p className="muted">
          {bills
            ? 'As faturas seguem o calendário. Este valor paga só o que estiver fora delas.'
            : 'Quanto vai para os cartões todo mês. Arraste e veja a data mudar.'}
        </p>
        <strong className="budget-panel-value">{money(budget)}</strong>
        <input
          aria-label="Orçamento do plano"
          type="range"
          min="0"
          max={maximum}
          step="100"
          value={budget}
          onChange={(event) => setBudget(Number(event.target.value))}
        />
        <Field label="Valor mensal (R$)">
          <input
            inputMode="decimal"
            key={budget}
            defaultValue={inputMoney(budget)}
            onBlur={(event) => {
              try {
                const value = cents(event.target.value)
                if (value >= 0) setBudget(value)
              } catch {
                event.target.value = inputMoney(budget)
              }
            }}
          />
        </Field>
        <div className="budget-panel-result">
          <p>
            Com {money(Math.abs(change))} {change >= 0 ? 'a mais' : 'a menos'} por mês
          </p>
          <strong>{plan.payoffDate ? monthLabel(plan.payoffDate) : 'Revise o orçamento'}</strong>
          <span>
            {plan.feasible
              ? `${money(plan.totalInterest)} de juros estimados`
              : 'O valor não quita a dívida em até 360 meses.'}
          </span>
        </div>
        <div className="budget-panel-left">
          <span>Sobra prevista no próximo mês</span>
          <strong>
            {money(data!.settings.monthly_income - data!.settings.budget - nextPayment)}
          </strong>
        </div>
        <p className="muted text-xs">
          Simulação com as taxas cadastradas. Alterar a reserva não movimenta dinheiro.
        </p>
      </AsyncForm>
    </Modal>
  )
}
