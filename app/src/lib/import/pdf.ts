import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { parseNubankStatement, type PdfToken } from './nubank'
import { findBoleto } from '../../../shared/boleto'

GlobalWorkerOptions.workerSrc = workerUrl

async function readPdfTokens(
  file: File,
  maxPages: number,
  signal?: AbortSignal,
  passwordHint = 'Exporte uma cópia sem senha.',
  pagesMessage = `Use um PDF com até ${maxPages} páginas.`,
) {
  if (signal?.aborted) throw new DOMException('Leitura cancelada.', 'AbortError')
  const task = getDocument({
    data: new Uint8Array(await file.arrayBuffer()),
    stopAtErrors: true,
    useSystemFonts: true,
  })
  const cancel = () => {
    void task.destroy()
  }
  signal?.addEventListener('abort', cancel, { once: true })
  try {
    const document = await task.promise
    if (document.numPages > maxPages) throw new Error(pagesMessage)
    const pages: PdfToken[][] = []
    for (let index = 1; index <= document.numPages; index++) {
      const page = await document.getPage(index)
      const content = await page.getTextContent()
      pages.push(
        content.items.flatMap((item) =>
          'str' in item ? [{ text: item.str, x: item.transform[4], y: item.transform[5] }] : [],
        ),
      )
      page.cleanup()
    }
    return pages
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error(`O PDF está protegido por senha. ${passwordHint}`)
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
    await task.destroy()
  }
}

export async function readPdfStatement(file: File, signal?: AbortSignal) {
  return parseNubankStatement(
    await readPdfTokens(
      file,
      30,
      signal,
      'Exporte uma cópia sem senha ou use CSV.',
      'Importe um extrato com até 30 páginas.',
    ),
  )
}

/** Groups tokens into visual lines, top to bottom. */
function lines(tokens: PdfToken[]) {
  const rows = new Map<number, PdfToken[]>()
  for (const token of tokens) {
    const y = Math.round(token.y / 3)
    rows.set(y, [...(rows.get(y) ?? []), token])
  }
  return [...rows]
    .sort(([a], [b]) => b - a)
    .map(([, row]) =>
      row
        .sort((a, b) => a.x - b.x)
        .map((token) => token.text)
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim(),
    )
    .filter(Boolean)
}

/** Best effort payee name: the text after the "Beneficiário" label, without document numbers. */
function payee(rows: string[]) {
  const clean = (text: string) =>
    text
      .replace(/benefici[aá]rio( final)?\s*:?/gi, '')
      .replace(/(CNPJ|CPF)[\s:/]*[\d./-]+/gi, '')
      .replace(/\d{2}\.?\d{3}\.?\d{3}\/?\d{4}-?\d{2}/g, '')
      .trim()
      .slice(0, 80)
  const index = rows.findIndex((row) => /benefici[aá]rio/i.test(row))
  if (index < 0) return ''
  const same = clean(rows[index])
  if (/[a-z]{3}/i.test(same)) return same
  const next = rows
    .slice(index + 1, index + 3)
    .map(clean)
    .find((row) => /[a-z]{3}/i.test(row))
  return next ?? ''
}

export async function readPdfBoleto(file: File, today: string) {
  const pages = await readPdfTokens(file, 5)
  const rows = pages.flatMap(lines)
  const boleto = findBoleto(rows.join('\n'), today)
  if (!boleto) throw new Error('Não encontrei o código do boleto neste PDF.')
  return { ...boleto, payee: payee(rows) }
}
