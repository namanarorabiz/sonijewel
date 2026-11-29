import { writeFileSync } from 'node:fs'
import { adapter, makeDatabase } from './sqlite'
import { seed } from '../worker/demo'
import { pack } from '../worker/backup'
import type { Env } from '../worker/auth'

const base = '2026-07-01'
const db = adapter(makeDatabase())
await seed(db, base)
const archive = JSON.parse(await pack({ DB: db, DEMO: 'true' } as Env))
archive.createdAt = base + 'T00:00:00.000Z'
const normalize = (status: unknown) =>
  typeof status === 'string' && /^\d{4}-\d\d-\d\d /.test(status)
    ? archive.createdAt
    : status
for (const rows of Object.values(archive.rows) as unknown[][][])
  for (const row of rows)
    for (let i = 0; i < row.length; i++) row[i] = normalize(row[i])
writeFileSync(
  new URL('../worker/demo-fixture.json', import.meta.url),
  JSON.stringify(archive) + '\n',
)
console.log('Generated reconciled demonstration archive')
