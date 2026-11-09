export const money = (cents: number) =>
  (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' })
export function cents(value: string): number {
  const raw = value.trim().replace(/\s|R\$/g, '')
  if (!/^-?(?:\d+|\d{1,3}(?:\.\d{3})+)(?:,\d{1,2})?$/.test(raw) && !/^-?\d+\.\d{1,2}$/.test(raw))
    throw new Error('Informe um valor em reais, como 150,00.')
  const normalized = raw.includes(',')
    ? raw.replace(/\./g, '').replace(',', '.')
    : /^-?\d+\.\d{1,2}$/.test(raw)
      ? raw
      : raw.replace(/\./g, '')
  if (!/^-?\d+(?:\.\d{1,2})?$/.test(normalized))
    throw new Error('Informe um valor em reais, como 150,00.')
  const result = Math.round(Number(normalized) * 100)
  if (!Number.isSafeInteger(result)) throw new Error('Valor muito alto.')
  return result
}
export const inputMoney = (value: number) =>
  (value / 100).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const monthLabel = (month: string) =>
  new Date(`${month}-01T12:00:00Z`).toLocaleDateString('pt-BR', {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  })
export const dateLabel = (date: string) =>
  new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    day: '2-digit',
    month: 'short',
    timeZone: 'UTC',
  })
export const localToday = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Manaus',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
export function download(name: string, data: string, type = 'text/plain') {
  const url = URL.createObjectURL(new Blob([data], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
