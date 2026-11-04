import { categories } from '../shared/types'
import { HttpError } from './errors'
export type Body = Record<string, unknown>
const fieldNames: Record<string, string> = {
  name: 'nome',
  email: 'e-mail',
  description: 'descrição',
  category: 'categoria',
  amount: 'valor',
  budget: 'orçamento mensal',
  debt_budget: 'reserva para dívidas',
  opening_balance: 'saldo inicial',
  monthly_income: 'receita prevista',
  monthly_rate: 'taxa mensal',
  due_day: 'dia de vencimento',
  credit_limit: 'limite do cartão',
  debt: 'saldo devedor',
  previous_debt: 'saldo anterior',
  strategy: 'estratégia',
  color: 'cor',
  date: 'data',
  due_date: 'vencimento',
  kind: 'tipo',
  content: 'mensagem',
  token: 'convite',
  sourceKey: 'identificador da linha',
  request_key: 'identificador do pagamento',
}
export function text(body: Body, key: string, max = 160, min = 1) {
  const value = body[key]
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max)
    throw new HttpError(400, `Confira o campo ${fieldNames[key] ?? key}.`)
  return value.trim()
}
export function amount(body: Body, key: string, min = 0, max = 100_000_000_000) {
  const value = body[key]
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < min || value > max)
    throw new HttpError(400, `Confira o valor de ${fieldNames[key] ?? key}.`)
  return value
}
export function date(body: Body, key: string) {
  const value = text(body, key, 10, 10)
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    !Number.isFinite(Date.parse(`${value}T12:00:00Z`)) ||
    new Date(`${value}T12:00:00Z`).toISOString().slice(0, 10) !== value ||
    value < '1900-01-01' ||
    value > '2200-12-31'
  )
    throw new HttpError(400, 'Informe uma data válida.')
  return value
}
export function category(body: Body) {
  const value = text(body, 'category', 40)
  if (!(categories as readonly string[]).includes(value))
    throw new HttpError(400, 'Selecione uma categoria válida.')
  return value
}
export async function readBody(request: Request): Promise<Body> {
  if (!/^application\/json(?:\s*;|$)/i.test(request.headers.get('content-type') ?? ''))
    throw new HttpError(415, 'Envie os dados em JSON.')
  const reader = request.body?.getReader()
  if (!reader) throw new HttpError(400, 'Envie os dados da operação.')
  const chunks: Uint8Array[] = []
  let size = 0
  try {
    while (true) {
      const chunk = await reader.read()
      if (chunk.done) break
      size += chunk.value.byteLength
      if (size > 512_000) {
        await reader.cancel()
        throw new HttpError(413, 'Os dados são muito grandes. Importe até 500 lançamentos por vez.')
      }
      chunks.push(chunk.value)
    }
  } finally {
    reader.releaseLock()
  }
  const bytes = new Uint8Array(size)
  let offset = 0
  for (const chunk of chunks) {
    bytes.set(chunk, offset)
    offset += chunk.byteLength
  }
  try {
    const value = JSON.parse(
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes),
    )
    if (!value || Array.isArray(value) || typeof value !== 'object') throw new Error()
    return value
  } catch {
    throw new HttpError(400, 'Não foi possível ler os dados enviados.')
  }
}
export function credentials(body: Body) {
  const email = text(body, 'email', 254).toLowerCase()
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    throw new HttpError(400, 'Informe um e-mail válido.')
  const password = body.password
  if (typeof password !== 'string' || password.length < 12 || password.length > 128)
    throw new HttpError(400, 'Use uma senha com 12 a 128 caracteres.')
  return { email, password }
}
export function passwordValue(body: Body, key: string) {
  const value = body[key]
  if (typeof value !== 'string' || value.length < 12 || value.length > 128)
    throw new HttpError(400, 'Use uma senha com 12 a 128 caracteres.')
  return value
}
