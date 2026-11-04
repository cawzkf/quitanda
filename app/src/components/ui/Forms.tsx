import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  useState,
  type FormEvent,
  type ReactElement,
  type ReactNode,
} from 'react'
import { Button } from './Button'

export function Field({
  label,
  hint,
  children,
}: {
  label: string
  hint?: string
  children: ReactNode
}) {
  const labelId = useId()
  const hintId = useId()
  const labelControls = (nodes: ReactNode): ReactNode =>
    Children.map(nodes, (node) => {
      if (!isValidElement(node)) return node
      const element = node as ReactElement<Record<string, unknown>>
      if (
        typeof element.type === 'string' &&
        ['input', 'select', 'textarea'].includes(element.type)
      )
        return cloneElement(element, {
          'aria-labelledby': labelId,
          'aria-describedby': hint ? hintId : undefined,
        })
      return element.props.children
        ? cloneElement(element, { children: labelControls(element.props.children as ReactNode) })
        : element
    })
  return (
    <label className="field">
      <span id={labelId}>{label}</span>
      {labelControls(children)}
      {hint && <small id={hintId}>{hint}</small>}
    </label>
  )
}
export function FormError({ message }: { message?: string }) {
  return message ? (
    <p role="alert" className="form-error">
      {message}
    </p>
  ) : null
}
export function AsyncForm({
  onSubmit,
  children,
  submitLabel = 'Salvar',
  onCancel,
  className = '',
}: {
  onSubmit: (form: FormData) => Promise<void>
  children: ReactNode
  submitLabel?: string
  onCancel?: () => void
  className?: string
}) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    const form = new FormData(event.currentTarget)
    setError('')
    setBusy(true)
    try {
      await onSubmit(form)
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form onSubmit={submit} className={`form-stack ${className}`}>
      <fieldset disabled={busy} className="form-stack border-0 p-0 m-0 min-w-0">
        {children}
      </fieldset>
      <FormError message={error} />
      <div className="form-actions">
        {onCancel && (
          <Button onPress={onCancel} isDisabled={busy}>
            Cancelar
          </Button>
        )}
        <Button type="submit" variant="primary" isDisabled={busy}>
          {busy ? 'Salvando…' : submitLabel}
        </Button>
      </div>
    </form>
  )
}
