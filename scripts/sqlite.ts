import { DatabaseSync, type SQLInputValue } from 'node:sqlite'
import { readFileSync, readdirSync } from 'node:fs'

export function makeDatabase() {
  const database = new DatabaseSync(':memory:')
  const folder = new URL('../migrations/', import.meta.url)
  const scripts = readdirSync(folder)
    .filter((file) => file.endsWith('.sql'))
    .sort()
  for (const script of scripts)
    database.exec(readFileSync(new URL(script, folder), 'utf8'))
  return database
}

export function adapter(database: DatabaseSync) {
  const prepare = (sql: string, values: SQLInputValue[] = []) => ({
    bind: (...args: SQLInputValue[]) => prepare(sql, args),
    first: async (key?: string) => {
      const row = database.prepare(sql).get(...values)
      return row ? (key ? row[key] : row) : null
    },
    all: async () => ({ results: database.prepare(sql).all(...values) }),
    run: async () => database.prepare(sql).run(...values),
    execute: () =>
      /^SELECT\b/.test(sql)
        ? { results: database.prepare(sql).all(...values) }
        : database.prepare(sql).run(...values),
  })
  return {
    prepare,
    batch: async (statements: ReturnType<typeof prepare>[]) => {
      database.exec('BEGIN')
      try {
        const result = statements.map((statement) => statement.execute())
        database.exec('COMMIT')
        return result
      } catch (error) {
        database.exec('ROLLBACK')
        throw error
      }
    },
  } as unknown as D1Database
}
