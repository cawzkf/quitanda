import type { ImportEntry } from '../csv.ts'

const MAX_BYTES = 1_000_000
const MAX_ENTRIES = 500

/** OFX 1.x files from Brazilian banks often declare Windows-1252; OFX 2.x is XML in UTF-8. */
export function decodeOfx(bytes: Uint8Array) {
  if (bytes.length > MAX_BYTES) throw new Error('Arquivo OFX muito grande. Use até 1 MB.')
  const head = new TextDecoder('latin1').decode(bytes.slice(0, 600))
  const legacy = /CHARSET:\s*(1252|ISO-8859-1|NONE)/i.test(head) && !/encoding="utf-8"/i.test(head)
  return new TextDecoder(legacy ? 'windows-1252' : 'utf-8').decode(bytes)
}

const unescape = (value: string) =>
  value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')

/** Reads a leaf value in both SGML (no closing tag) and XML forms. */
function field(block: string, name: string) {
  const match = block.match(new RegExp(`<${name}>([^<\\r\\n]*)`, 'i'))
  return match ? unescape(match[1]).trim() : ''
}

function readAmount(raw: string) {
  const value = raw.replace(/\s/g, '')
  const normalized =
    value.includes(',') && !value.includes('.')
      ? value.replace(',', '.')
      : value.includes(',') && value.includes('.')
        ? value.replace(/\./g, '').replace(',', '.')
        : value
  if (!/^[-+]?\d+(\.\d+)?$/.test(normalized)) return null
  return Math.round(Number(normalized) * 100)
}

function readDate(raw: string) {
  const match = raw.match(/^(\d{4})(\d{2})(\d{2})/)
  if (!match) return null
  const date = `${match[1]}-${match[2]}-${match[3]}`
  return new Date(`${date}T12:00:00Z`).toISOString().slice(0, 10) === date ? date : null
}

/**
 * Bank and card statements in OFX. On a card statement only purchases are kept: the bill
 * payment already comes from the account statement, so importing it again would double count.
 */
export function parseOfx(source: string): ImportEntry[] {
  if (!/<OFX>/i.test(source))
    throw new Error('Arquivo OFX não reconhecido. Exporte o extrato no formato OFX pelo seu banco.')
  const card = /<CCSTMTRS>/i.test(source)
  const blocks = [...source.matchAll(/<STMTTRN>([\s\S]*?)<\/STMTTRN>/gi)].map((match) => match[1])
  const entries: ImportEntry[] = []
  blocks.forEach((block, index) => {
    const date = readDate(field(block, 'DTPOSTED'))
    const amount = readAmount(field(block, 'TRNAMT'))
    if (!date || amount === null)
      throw new Error(`Confira a data e o valor da transação ${index + 1} do OFX.`)
    if (amount === 0 || (card && amount > 0)) return
    const name = field(block, 'NAME')
    const memo = field(block, 'MEMO')
    const description = (
      name && memo && !memo.toLowerCase().includes(name.toLowerCase())
        ? `${name} · ${memo}`
        : memo || name || field(block, 'TRNTYPE') || 'Transação'
    ).slice(0, 160)
    const billPayment =
      !card && amount < 0 && /pagamento (de )?fatura|pgto\.? fatura/i.test(description)
    entries.push({
      date,
      kind: amount < 0 ? 'expense' : 'income',
      description,
      amount: Math.abs(amount),
      category: billPayment ? 'Dívidas' : 'Sem categoria',
      sourceKey: field(block, 'FITID') || String(index),
    })
  })
  if (!entries.length) throw new Error('Nenhuma transação encontrada neste OFX.')
  if (entries.length > MAX_ENTRIES)
    throw new Error('Importe até 500 lançamentos por vez. Exporte um período menor no seu banco.')
  return entries
}
