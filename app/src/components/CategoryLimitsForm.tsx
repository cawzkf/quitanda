import { useApp } from '../state/useApp'
import { cents, inputMoney, monthLabel } from '../lib/money'
import { categoryLabel, limitCategories } from '../lib/spending'
import { Modal } from './ui/Modal'
import { AsyncForm, Field } from './ui/Forms'

export function CategoryLimitsForm({ onClose }: { onClose: () => void }) {
  const { data, month, mutate, notify } = useApp()
  return (
    <Modal title="Limites do mês" onClose={onClose} wide>
      <AsyncForm
        submitLabel="Salvar limites"
        onCancel={onClose}
        onSubmit={async (form) => {
          await mutate('/category-limits', 'PATCH', {
            limits: limitCategories.map((category) => {
              const value = String(form.get(category) ?? '').trim()
              return { category, amount: value ? cents(value) : null }
            }),
          })
          notify('Limites do mês atualizados.')
          onClose()
        }}
      >
        <p className="muted">{monthLabel(month)} · Deixe em branco para não definir um limite.</p>
        <div className="form-grid limits-grid">
          {limitCategories.map((category) => {
            const limit = data!.categoryLimits.find((limit) => limit.category === category)
            return (
              <Field key={category} label={`${categoryLabel(category)} (R$)`}>
                <input
                  name={category}
                  inputMode="decimal"
                  placeholder="Sem limite"
                  defaultValue={limit ? inputMoney(limit.amount) : ''}
                />
              </Field>
            )
          })}
        </div>
      </AsyncForm>
    </Modal>
  )
}
