import { useEffect, useRef, useState } from 'react'
import { Upload, FileDown } from 'lucide-react'
import { categories } from '../../shared/types'
import { identifyImportRows, importIdentity } from '../../shared/importIdentity'
import { parseCsv, type ImportEntry } from '../lib/csv'
import { decodeOfx, parseOfx } from '../lib/import/ofx'
import { download, money } from '../lib/money'
import { useApp } from '../state/useApp'
import { useBanca } from '../state/bancaContext'
import { Modal } from './ui/Modal'
import { Button } from './ui/Button'
import { FormError } from './ui/Forms'

const MAX_FILES = 12
const BATCH = 500

/** Reads one statement locally; the file hash keeps source keys distinct across files. */
async function readFile(file: File, signal: AbortSignal) {
  const parsed = /\.pdf$/i.test(file.name)
    ? await (await import('../lib/import/pdf')).readPdfStatement(file, signal)
    : /\.ofx$/i.test(file.name)
      ? parseOfx(decodeOfx(new Uint8Array(await file.arrayBuffer())))
      : parseCsv(await file.text())
  const hash = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await file.arrayBuffer()))]
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('')
  return identifyImportRows(parsed).map((row) => ({
    ...row,
    sourceKey: `${hash}:${row.sourceKey}`,
  }))
}

export function ImportForm({ onClose }: { onClose: () => void }) {
  const { mutate, notify, query } = useApp()
  const { banca } = useBanca()
  const [rows, setRows] = useState<ImportEntry[]>([])
  const [selected, setSelected] = useState<Set<number>>(new Set())
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [reading, setReading] = useState(false)
  const [filename, setFilename] = useState('')
  const [existing, setExisting] = useState<Set<string>>(new Set())
  const duplicates = new Set(
    rows.flatMap((row, index) =>
      existing.has(importIdentity(row, row.occurrence ?? 1)) ? [index] : [],
    ),
  )
  const available = rows.flatMap((_, index) => (duplicates.has(index) ? [] : [index]))
  const selectedCount = available.filter((index) => selected.has(index)).length
  const activeRead = useRef<AbortController | null>(null)
  useEffect(() => () => activeRead.current?.abort(), [])
  const read = async (files: File[]) => {
    activeRead.current?.abort()
    const request = new AbortController()
    activeRead.current = request
    setError('')
    setRows([])
    setSelected(new Set())
    setFilename('')
    if (!files.length) return
    if (files.length > MAX_FILES) {
      setError(`Escolha até ${MAX_FILES} arquivos por vez.`)
      return
    }
    for (const file of files) {
      const isPdf = /\.pdf$/i.test(file.name)
      const isOfx = /\.ofx$/i.test(file.name)
      if (!isPdf && !isOfx && !/\.csv$/i.test(file.name)) {
        setError(`${file.name}: escolha um extrato OFX, um PDF do Nubank ou um arquivo CSV.`)
        return
      }
      if (file.size > (isPdf ? 5_000_000 : isOfx ? 1_000_000 : 512_000)) {
        setError(
          `${file.name}: ${isPdf ? 'use um PDF com até 5 MB e 30 páginas.' : isOfx ? 'use um OFX com até 1 MB.' : 'use um CSV com até 500 KB.'}`,
        )
        return
      }
    }
    setReading(true)
    try {
      const seen = new Set<string>()
      const identified: ImportEntry[] = []
      for (const file of files) {
        const fileRows = await readFile(file, request.signal).catch((error: Error) => {
          throw new Error(files.length > 1 ? `${file.name}: ${error.message}` : error.message)
        })
        if (request.signal.aborted) return
        for (const row of fileRows) {
          const identity = importIdentity(row, row.occurrence ?? 1)
          if (seen.has(identity)) continue
          seen.add(identity)
          identified.push(row)
        }
      }
      const dates = identified.map((row) => row.date).sort()
      const imported = new Set(
        dates.length
          ? await query<string[]>(
              `/import/identities?from=${dates[0]}&to=${dates.at(-1)}`,
              request.signal,
            )
          : [],
      )
      if (request.signal.aborted) return
      setExisting(imported)
      setRows(identified)
      setSelected(
        new Set(
          identified.flatMap((row, index) =>
            imported.has(importIdentity(row, row.occurrence ?? 1)) ? [] : [index],
          ),
        ),
      )
      setFilename(
        files.length === 1
          ? files[0].name
          : `${files.length} arquivos: ${files.map((file) => file.name).join(', ')}`,
      )
    } catch (error) {
      if (!request.signal.aborted) setError((error as Error).message)
    } finally {
      if (!request.signal.aborted) setReading(false)
    }
  }
  const update = (index: number, patch: Partial<ImportEntry>) =>
    setRows((previous) =>
      previous.map((row, rowIndex) => (rowIndex === index ? { ...row, ...patch } : row)),
    )
  const submit = async () => {
    setBusy(true)
    setError('')
    try {
      const entries = rows.filter((_, index) => selected.has(index) && !duplicates.has(index))
      const result = { imported: 0, total: 0 }
      for (let start = 0; start < entries.length; start += BATCH) {
        const batch = await mutate<{ imported: number; total: number }>('/import', 'POST', {
          entries: entries.slice(start, start + BATCH),
        })
        result.imported += batch.imported
        result.total += batch.total
      }
      notify(
        `${result.imported} lançamento(s) importado(s). ${result.total - result.imported} já estavam importados.`,
      )
      onClose()
    } catch (error) {
      setError((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Modal title="Importar extrato" onClose={onClose} wide>
      <div className="form-stack">
        <p className="muted">
          Use o extrato em OFX, que quase todo banco exporta, um extrato de conta do Nubank em PDF
          ou um CSV no modelo da Quitanda. O arquivo é lido no seu navegador; somente os lançamentos
          que você confirmar são enviados ao servidor.
        </p>
        <Button
          onPress={() =>
            download(
              'modelo-quitanda.csv',
              'data;descricao;valor;categoria;tipo\n2026-10-01;Salário;3500,00;Salário;receita\n2026-10-02;Mercado;-150,00;Mercado;gasto\n',
              'text/csv;charset=utf-8',
            )
          }
        >
          <FileDown size={16} />
          Baixar modelo CSV
        </Button>
        <label className="upload-zone">
          <Upload size={24} />
          <strong>
            {reading
              ? 'Lendo e conferindo o extrato…'
              : filename || 'Escolha um ou mais extratos OFX, PDF ou CSV'}
          </strong>
          <span>
            OFX: até 1 MB · PDF Nubank: até 5 MB · CSV: até 500 KB · até 500 lançamentos e{' '}
            {MAX_FILES} arquivos
          </span>
          <input
            type="file"
            multiple
            aria-label="Arquivos do extrato"
            accept=".ofx,application/x-ofx,.csv,text/csv,.pdf,application/pdf"
            disabled={busy}
            onChange={(event) => void read([...(event.target.files ?? [])])}
          />
        </label>
        {reading && (
          <p role="status" className="muted text-sm">
            Conferindo o arquivo. Nada será salvo antes da sua confirmação.
          </p>
        )}
        {rows.length > 0 && (
          <>
            <p>
              <strong>
                {selectedCount} de {rows.length} lançamento(s)
              </strong>{' '}
              para {banca === 'minha' ? 'Minha banca (privados)' : 'Nossa banca (compartilhados)'}.
              Revise os tipos e as categorias. Desmarque transferências que você não quer
              contabilizar.
            </p>
            {duplicates.size > 0 && (
              <p role="status" className="info-banner">
                {duplicates.size === rows.length
                  ? 'Todos os lançamentos deste extrato já estão na banca.'
                  : `${duplicates.size} lançamento(s) já estão na banca. Somente os novos serão acrescentados.`}
              </p>
            )}
            <div className="table-scroll import-preview">
              <table>
                <thead>
                  <tr>
                    <th>
                      <input
                        type="checkbox"
                        aria-label="Selecionar todos os lançamentos"
                        checked={
                          available.length > 0 && available.every((index) => selected.has(index))
                        }
                        disabled={!available.length}
                        onChange={(event) =>
                          setSelected(event.target.checked ? new Set(available) : new Set())
                        }
                      />
                    </th>
                    <th>Data</th>
                    <th>Descrição</th>
                    <th>Tipo</th>
                    <th>Categoria</th>
                    <th>Valor</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, index) => (
                    <tr
                      key={index}
                      style={{ opacity: selected.has(index) && !duplicates.has(index) ? 1 : 0.5 }}
                    >
                      <td>
                        <input
                          type="checkbox"
                          aria-label={`Importar lançamento ${index + 1}`}
                          checked={selected.has(index) && !duplicates.has(index)}
                          disabled={duplicates.has(index)}
                          onChange={(event) =>
                            setSelected((previous) => {
                              const next = new Set(previous)
                              if (event.target.checked) next.add(index)
                              else next.delete(index)
                              return next
                            })
                          }
                        />
                      </td>
                      <td>{row.date.split('-').reverse().join('/')}</td>
                      <td>
                        {row.description}
                        {duplicates.has(index) && (
                          <small className="block text-ink-green">Já importado</small>
                        )}
                      </td>
                      <td>
                        <select
                          aria-label={`Tipo do lançamento ${index + 1}`}
                          value={row.kind}
                          onChange={(event) =>
                            update(index, { kind: event.target.value as ImportEntry['kind'] })
                          }
                        >
                          <option value="expense">Gasto</option>
                          <option value="income">Receita</option>
                        </select>
                      </td>
                      <td>
                        <select
                          aria-label={`Categoria do lançamento ${index + 1}`}
                          value={row.category}
                          onChange={(event) => update(index, { category: event.target.value })}
                        >
                          {categories.map((category) => (
                            <option key={category}>{category}</option>
                          ))}
                        </select>
                      </td>
                      <td>{money(row.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="muted text-xs">
              Um extrato atualizado acrescenta apenas os lançamentos novos nesta banca, preservando
              as categorias já ajustadas. Pagamentos de fatura importados não alteram
              automaticamente o saldo devedor dos cartões cadastrados. Nesse caso, atualize o saldo
              em Editar cartão, sem registrar o mesmo gasto novamente.
            </p>
          </>
        )}
        <FormError message={error} />
        <div className="form-actions">
          <Button onPress={onClose} isDisabled={busy}>
            Cancelar
          </Button>
          <Button
            variant="primary"
            isDisabled={!selectedCount || busy || reading}
            onPress={() => void submit()}
          >
            {busy ? 'Importando…' : `Importar ${selectedCount || ''} lançamento(s)`}
          </Button>
        </div>
      </div>
    </Modal>
  )
}
