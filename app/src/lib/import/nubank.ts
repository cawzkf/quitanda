import { cents } from '../money.ts'
import type { ImportEntry } from '../csv.ts'

export type PdfToken = { text: string; x: number; y: number }
const months: Record<string, string> = {
  JAN: '01',
  FEV: '02',
  MAR: '03',
  ABR: '04',
  MAI: '05',
  JUN: '06',
  JUL: '07',
  AGO: '08',
  SET: '09',
  OUT: '10',
  NOV: '11',
  DEZ: '12',
}
function readAmount(value: string): number | null {
  const normalized = value.replace(/[R$\s+]/g, '').replace('−', '-')
  if (!/^-?\d{1,3}(?:\.\d{3})*,\d{2}$/.test(normalized) && !/^-?\d+,\d{2}$/.test(normalized))
    return null
  return Math.abs(cents(normalized))
}

/** Adapter for the Nubank account statement layout; refuses partial/unreconciled imports. */
export function parseNubankStatement(pages: PdfToken[][]): ImportEntry[] {
  if (!pages.length || pages.length > 30) throw new Error('Importe um extrato com até 30 páginas.')
  if (!pages.flat().some((token) => /nubank|nu pagamentos/i.test(token.text)))
    throw new Error(
      'Este PDF não foi reconhecido como extrato de conta do Nubank. Use o modelo CSV para outros formatos.',
    )
  let currentDate = ''
  let group = ''
  let kind: ImportEntry['kind'] = 'expense'
  const groups = new Map<string, { expected: number; actual: number }>()
  const periodTotals = new Map<string, number>()
  const entries: ImportEntry[] = []
  for (let pageIndex = 0; pageIndex < pages.length; pageIndex++) {
    const tokens = pages[pageIndex]
      .filter((token) => token.text.trim())
      .sort((a, b) => (Math.abs(a.y - b.y) < 2 ? a.x - b.x : b.y - a.y))
    const lines: PdfToken[][] = []
    for (const token of tokens) {
      const line = lines.at(-1)
      if (line && Math.abs(line[0].y - token.y) < 2) line.push(token)
      else lines.push([token])
    }
    for (const line of lines) {
      const day = line.find(
        (token) =>
          token.x < 110 &&
          /^\d{2}\s+(?:JAN|FEV|MAR|ABR|MAI|JUN|JUL|AGO|SET|OUT|NOV|DEZ)\s+\d{4}$/i.test(
            token.text.trim(),
          ),
      )
      if (day) {
        const [date, month, year] = day.text.trim().toUpperCase().split(/\s+/)
        currentDate = `${year}-${months[month]}-${date}`
        if (new Date(`${currentDate}T12:00:00Z`).toISOString().slice(0, 10) !== currentDate)
          throw new Error('O extrato contém uma data inválida.')
        group = ''
      }
      const amount = readAmount(
        line
          .filter((token) => token.x >= 450)
          .map((token) => token.text)
          .join(''),
      )
      const summary = line.find((token) => /^Total de (entradas|saídas)$/i.test(token.text.trim()))
      if (summary && amount !== null) {
        const summaryKind = /entradas/i.test(summary.text) ? 'income' : 'expense'
        if (summary.x > 300 && pageIndex === 0) {
          periodTotals.set(summaryKind, amount)
          continue
        }
        if (summary.x < 210 && currentDate) {
          kind = summaryKind
          group = `${currentDate}:${kind}`
          if (!groups.has(group)) groups.set(group, { expected: amount, actual: 0 })
          else if (groups.get(group)!.expected !== amount)
            throw new Error(
              'O extrato contém totais diários incompatíveis. Use CSV para revisar os lançamentos.',
            )
          continue
        }
      }
      const type = line
        .filter((token) => token.x >= 110 && token.x < 240)
        .map((token) => token.text.trim())
        .join(' ')
      if (!group || !type || amount === null || /^Total|Saldo/i.test(type)) continue
      const counterparty = line
        .filter((token) => token.x >= 240 && token.x < 450)
        .map((token) => token.text.trim())
        .join(' ')
        .split(/\s+-\s+/)[0]
        .trim()
      const description = `${type}${counterparty ? ` · ${counterparty}` : ''}`.slice(0, 160)
      if (!amount) continue
      entries.push({
        date: currentDate,
        kind,
        description,
        amount,
        category: /pagamento de fatura/i.test(type) ? 'Dívidas' : 'Outros',
        sourceKey: String(entries.length),
      })
      groups.get(group)!.actual += amount
    }
  }
  if (!entries.length)
    throw new Error(
      'Nenhum lançamento reconhecido. Use um extrato de conta do Nubank com texto selecionável, ou importe CSV.',
    )
  if (entries.length > 500)
    throw new Error('Importe até 500 lançamentos por vez. Exporte um período menor no Nubank.')
  if ([...groups.values()].some((group) => group.actual !== group.expected))
    throw new Error(
      'Não foi possível conferir todos os lançamentos com os totais diários do PDF. Nenhum dado foi importado. Tente exportar um período menor ou usar CSV.',
    )
  for (const [kind, total] of periodTotals) {
    if (
      entries
        .filter((entry) => entry.kind === kind)
        .reduce((sum, entry) => sum + entry.amount, 0) !== total
    )
      throw new Error(
        'Os lançamentos extraídos não conferem com os totais do período. Nenhum dado foi importado. Use CSV para revisar.',
      )
  }
  return entries
}
