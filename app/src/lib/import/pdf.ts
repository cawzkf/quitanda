import { getDocument, GlobalWorkerOptions } from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import { parseNubankStatement, type PdfToken } from './nubank'

GlobalWorkerOptions.workerSrc = workerUrl

export async function readPdfStatement(file: File, signal?: AbortSignal) {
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
    if (document.numPages > 30) throw new Error('Importe um extrato com até 30 páginas.')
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
    return parseNubankStatement(pages)
  } catch (error) {
    if (error instanceof Error && error.name === 'PasswordException')
      throw new Error('O PDF está protegido por senha. Exporte uma cópia sem senha ou use CSV.')
    throw error
  } finally {
    signal?.removeEventListener('abort', cancel)
    await task.destroy()
  }
}
