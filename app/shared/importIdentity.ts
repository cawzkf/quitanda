export type ImportTransaction = {
  date: string
  kind: 'income' | 'expense'
  amount: number
  description: string
}
export type ImportSource = { sourceKind?: ImportTransaction['kind']; occurrence?: number }
export type ExistingImport = ImportTransaction & {
  id: string
  created_at: string
  import_key?: string | null
  import_identity?: string | null
}

/** Category and file bytes are deliberately excluded: both can change after an export. */
export function importBase(row: ImportTransaction & ImportSource) {
  return JSON.stringify([
    1,
    row.date,
    row.sourceKind ?? row.kind,
    row.amount,
    row.description.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR'),
  ])
}

export function importIdentity(row: ImportTransaction & ImportSource, occurrence: number) {
  return `${importBase(row).slice(0, -1)},${occurrence}]`
}

/** Assign before selection so unchecking the first equal row doesn't renumber the second. */
export function identifyImportRows<T extends ImportTransaction>(rows: T[]) {
  const counts = new Map<string, number>()
  return rows.map((row) => {
    const base = importBase(row)
    const occurrence = (counts.get(base) ?? 0) + 1
    counts.set(base, occurrence)
    return { ...row, sourceKind: row.kind, occurrence }
  })
}

/** Read-only compatibility for imports saved before content identities existed. */
export function existingImportIdentities(rows: ExistingImport[]) {
  const imported = rows.filter((row) => row.import_key)
  const occupied = new Set(
    imported.flatMap((row) => (row.import_identity ? [row.import_identity] : [])),
  )
  const counts = new Map<string, number>()
  return [...imported]
    .sort((a, b) => a.created_at.localeCompare(b.created_at) || a.id.localeCompare(b.id))
    .map((row) => {
      if (row.import_identity) return { id: row.id, identity: row.import_identity, legacy: false }
      const base = importBase(row)
      let occurrence = (counts.get(base) ?? 0) + 1
      while (occupied.has(importIdentity(row, occurrence))) occurrence++
      counts.set(base, occurrence)
      const identity = importIdentity(row, occurrence)
      occupied.add(identity)
      return { id: row.id, identity, legacy: true }
    })
}
