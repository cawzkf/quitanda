import type { DatabaseSync } from 'node:sqlite'

type Value = string | number | null

/** D1's async API over node:sqlite, covering the calls the worker makes (first, all, run, batch). */
export function createD1(sqlite: DatabaseSync, onQuery: () => void = () => {}) {
  class Statement {
    sql: string
    values: Value[] = []
    constructor(sql: string) {
      this.sql = sql
    }
    bind(...values: Value[]) {
      if (values.length > 100) throw new Error('D1 allows at most 100 bound parameters')
      this.values = values
      return this
    }
    allSync() {
      onQuery()
      return { results: sqlite.prepare(this.sql).all(...this.values), success: true, meta: {} }
    }
    runSync() {
      onQuery()
      const result = sqlite.prepare(this.sql).run(...this.values)
      return { results: [], success: true, meta: { changes: Number(result.changes) } }
    }
    async first() {
      onQuery()
      return sqlite.prepare(this.sql).get(...this.values) ?? null
    }
    async all() {
      return this.allSync()
    }
    async run() {
      return this.runSync()
    }
  }
  return {
    prepare(sql: string) {
      return new Statement(sql)
    },
    /** Runs synchronously so no other request can interleave SQL inside the transaction. */
    async batch(statements: Statement[]) {
      sqlite.exec('BEGIN IMMEDIATE')
      try {
        const results = statements.map((statement) =>
          /^\s*(SELECT|WITH)\b/i.test(statement.sql) ? statement.allSync() : statement.runSync(),
        )
        sqlite.exec('COMMIT')
        return results
      } catch (error) {
        sqlite.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
}
