import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { DatabaseSync } from 'node:sqlite'

/** Applies pending migrations in name order, tracked in the same d1_migrations table wrangler uses. */
export function migrate(sqlite: DatabaseSync, directory: string) {
  sqlite.exec(
    'CREATE TABLE IF NOT EXISTS d1_migrations(id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP)',
  )
  const applied = new Set(
    sqlite
      .prepare('SELECT name FROM d1_migrations')
      .all()
      .map((row) => String(row.name)),
  )
  const pending = readdirSync(directory)
    .filter((name) => name.endsWith('.sql') && !applied.has(name))
    .sort()
  for (const name of pending) {
    sqlite.exec('BEGIN IMMEDIATE')
    try {
      sqlite.exec(readFileSync(join(directory, name), 'utf8'))
      sqlite.prepare('INSERT INTO d1_migrations(name) VALUES (?)').run(name)
      sqlite.exec('COMMIT')
    } catch (error) {
      sqlite.exec('ROLLBACK')
      throw new Error(`Migration ${name} failed: ${(error as Error).message}`, { cause: error })
    }
  }
  return pending
}
