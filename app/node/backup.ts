import { existsSync, mkdirSync, readdirSync, renameSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

const pattern = /^quitanda-\d{4}-\d{2}-\d{2}\.sqlite$/

/** One consistent copy per UTC day via VACUUM INTO, written to a temp name first; keeps the newest `keep`. */
export function backup(sqlite: DatabaseSync, directory: string, keep: number, now = new Date()) {
  mkdirSync(directory, { recursive: true })
  const target = join(directory, `quitanda-${now.toISOString().slice(0, 10)}.sqlite`)
  let created: string | null = null
  if (!existsSync(target)) {
    const temporary = `${target}.tmp`
    rmSync(temporary, { force: true })
    sqlite.prepare('VACUUM INTO ?').run(temporary)
    renameSync(temporary, target)
    created = target
  }
  const copies = readdirSync(directory)
    .filter((name) => pattern.test(name))
    .sort()
  for (const name of copies.slice(0, Math.max(0, copies.length - keep)))
    rmSync(join(directory, name))
  return created
}
