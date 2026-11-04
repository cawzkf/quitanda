import { useState } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import type { Bill } from '../../shared/types'
import { useApp } from '../state/useApp'
import { money, dateLabel } from '../lib/money'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { AsyncForm } from './ui/Forms'
import { Empty } from './ui/Empty'

export function BillsManager({
  onClose,
  onEdit,
  onPay,
}: {
  onClose: () => void
  onEdit: (bill: Bill) => void
  onPay: (bill: Bill) => void
}) {
  const { data, session, mutate, notify } = useApp()
  const [remove, setRemove] = useState<Bill | null>(null)
  const [showPaid, setShowPaid] = useState(false)
  const bills = data!.bills.filter((bill) => showPaid || !bill.paid_entry_id)
  return (
    <Modal title={remove ? 'Excluir conta?' : 'Contas a pagar'} onClose={onClose} wide>
      {remove ? (
        <AsyncForm
          onCancel={() => setRemove(null)}
          submitLabel="Excluir conta"
          onSubmit={async () => {
            await mutate(`/bills/${remove.id}`, 'DELETE')
            notify('Conta excluída.')
            setRemove(null)
          }}
        >
          <p>
            Excluir <strong>{remove.description}</strong>, de {money(remove.amount)}?
          </p>
          {remove.paid_entry_id && (
            <p className="muted">O gasto do pagamento continuará no histórico.</p>
          )}
        </AsyncForm>
      ) : (
        <>
          <label className="flex items-center gap-2 text-sm mb-4">
            <input
              type="checkbox"
              checked={showPaid}
              onChange={(event) => setShowPaid(event.target.checked)}
            />
            Mostrar contas já pagas
          </label>
          {!bills.length ? (
            <Empty title="Nenhuma conta para mostrar">
              As contas cadastradas nesta banca aparecem aqui.
            </Empty>
          ) : (
            <div className="table-scroll">
              <table>
                <thead>
                  <tr>
                    <th>Conta</th>
                    <th>Vencimento</th>
                    <th>Valor</th>
                    <th>Status</th>
                    <th>Ações</th>
                  </tr>
                </thead>
                <tbody>
                  {bills.map((bill) => (
                    <tr key={bill.id}>
                      <td>
                        <strong>{bill.description}</strong>
                        <small className="block muted">{bill.owner_name}</small>
                      </td>
                      <td>{dateLabel(bill.due_date)}</td>
                      <td>{money(bill.amount)}</td>
                      <td>
                        {bill.paid_entry_id
                          ? 'Paga'
                          : bill.due_date < data!.today
                            ? 'Em atraso'
                            : 'Em aberto'}
                      </td>
                      <td>
                        {bill.owner_id === session!.user.id && (
                          <div className="flex justify-end">
                            {!bill.paid_entry_id && (
                              <>
                                <button
                                  className="icon-button"
                                  aria-label={`Marcar ${bill.description} como paga`}
                                  onClick={() => onPay(bill)}
                                >
                                  <Check size={16} />
                                </button>
                                <button
                                  className="icon-button"
                                  aria-label={`Editar conta ${bill.description}`}
                                  onClick={() => onEdit(bill)}
                                >
                                  <Pencil size={15} />
                                </button>
                              </>
                            )}
                            <button
                              className="icon-button"
                              aria-label={`Excluir conta ${bill.description}`}
                              onClick={() => setRemove(bill)}
                            >
                              <Trash2 size={15} />
                            </button>
                          </div>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <div className="form-actions mt-5">
            <Button onPress={onClose}>Fechar</Button>
          </div>
        </>
      )}
    </Modal>
  )
}
