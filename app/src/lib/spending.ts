import type { Entry } from '../../shared/types'

export const limitCategories = [
  'Restaurantes',
  'Moradia',
  'Mercado',
  'Transporte',
  'Assinaturas',
  'Saúde',
  'Estética',
  'Lazer',
  'Educação',
  'Dívidas',
  'Outros',
]
export const categoryLabel = (category: string) => (category === 'Moradia' ? 'Casa' : category)
export const categoryNotice = (result?: { updated?: number }) =>
  result?.updated && result.updated > 1
    ? `Categoria aplicada a ${result.updated} lançamentos deste estabelecimento.`
    : 'Categoria atualizada.'
export const unclassified = (entry: Entry) => entry.category === 'Sem categoria'
export function suggestedCategory(description: string): string | undefined {
  const text = description.toLocaleLowerCase('pt-BR')
  if (/ifood|restaurante|coco bambu|burger|pizzaria/.test(text)) return 'Restaurantes'
  if (/netflix|spotify|prime video|assinatura/.test(text)) return 'Assinaturas'
  if (/uber|99app|combustível|posto de gasolina/.test(text)) return 'Transporte'
  if (/supermercado|pão de açúcar|carrefour|atacadão/.test(text)) return 'Mercado'
  if (/estética|estetica|salão|salao|manicure|cabeleireir|barbearia|depila/.test(text))
    return 'Estética'
}
export function dayLabel(date: string, today: string) {
  const label = new Date(`${date}T12:00:00Z`).toLocaleDateString('pt-BR', {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  })
  const yesterday = new Date(`${today}T12:00:00Z`)
  yesterday.setUTCDate(yesterday.getUTCDate() - 1)
  const prefix =
    date === today ? 'Hoje, ' : date === yesterday.toISOString().slice(0, 10) ? 'Ontem, ' : ''
  return `${prefix}${label}`
}
export function shiftMonth(month: string, offset: number) {
  const date = new Date(`${month}-15T12:00:00Z`)
  date.setUTCMonth(date.getUTCMonth() + offset)
  return date.toISOString().slice(0, 7)
}
export function groupDays(entries: Entry[]) {
  const groups = new Map<string, Entry[]>()
  for (const entry of entries) {
    const day = groups.get(entry.date)
    if (day) day.push(entry)
    else groups.set(entry.date, [entry])
  }
  return [...groups.entries()].sort(([a], [b]) => b.localeCompare(a))
}
