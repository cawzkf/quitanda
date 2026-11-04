import { categories } from '../../shared/types.ts'
import { cents } from './money.ts'
import type { ImportSource } from '../../shared/importIdentity.ts'
export type ImportEntry = ImportSource & {
  kind: 'income' | 'expense'
  description: string
  amount: number
  date: string
  category: string
  sourceKey: string
}
export function parseCsv(source: string): ImportEntry[] {
  if (source.length > 512_000) throw new Error('Arquivo muito grande. Use até 500 KB.')
  const input = source.replace(/^\uFEFF/, '')
  const firstLine = input.split(/\r?\n/)[0]
  const separator = firstLine.includes(';') ? ';' : ','
  const rows: string[][] = []
  let row: string[] = [],
    field = '',
    quoted = false
  for (let index = 0; index < input.length; index++) {
    const char = input[index]
    if (char === '"') {
      if (quoted && input[index + 1] === '"') {
        field += '"'
        index++
      } else quoted = !quoted
    } else if (char === separator && !quoted) {
      row.push(field.trim())
      field = ''
    } else if ((char === '\n' || char === '\r') && !quoted) {
      if (char === '\r' && input[index + 1] === '\n') index++
      row.push(field.trim())
      if (row.some(Boolean)) rows.push(row)
      row = []
      field = ''
    } else field += char
  }
  if (quoted) throw new Error('O CSV contém aspas sem fechamento.')
  row.push(field.trim())
  if (row.some(Boolean)) rows.push(row)
  const headers =
    rows.shift()?.map((header) =>
      header
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .toLowerCase(),
    ) ?? []
  const required = ['data', 'descricao', 'valor']
  if (required.some((header) => !headers.includes(header)))
    throw new Error(
      'Use as colunas data, descricao e valor. Baixe o modelo para conferir o formato.',
    )
  if (!rows.length || rows.length > 500) throw new Error('Importe de 1 a 500 lançamentos por vez.')
  return rows.map((row, index) => {
    const get = (key: string) => row[headers.indexOf(key)] ?? ''
    const rawDate = get('data')
    const date = /^\d{2}\/\d{2}\/\d{4}$/.test(rawDate)
      ? rawDate.split('/').reverse().join('-')
      : rawDate
    const amount = cents(get('valor'))
    const description = get('descricao')
    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(date) ||
      !Number.isFinite(Date.parse(`${date}T12:00:00Z`)) ||
      new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) !== date ||
      !description ||
      description.length > 160 ||
      amount === 0
    )
      throw new Error(`Confira data, descrição e valor na linha ${index + 2}.`)
    const category = get('categoria') || 'Outros'
    if (!(categories as readonly string[]).includes(category))
      throw new Error(`Categoria inválida na linha ${index + 2}: ${category}.`)
    const type = get('tipo').toLowerCase()
    if (type && !['receita', 'gasto', 'income', 'expense'].includes(type))
      throw new Error(`Tipo inválido na linha ${index + 2}. Use receita ou gasto.`)
    const kind = type
      ? ['receita', 'income'].includes(type)
        ? 'income'
        : 'expense'
      : amount < 0
        ? 'expense'
        : 'income'
    return { kind, description, amount: Math.abs(amount), date, category, sourceKey: String(index) }
  })
}
