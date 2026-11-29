import { storage } from './storage'
import { all, DAY } from './engine'
import { sha, type Env } from './auth'
import fixture from './demo-fixture.json' with { type: 'json' }
const tables = {
  settings: 'key value',
  rates: 'id effective_at gold silver gold_basis silver_basis',
  parties: 'id name type phone email address gstin notes created_at',
  transactions:
    'id reference type date party_id description amount method data reverses posted_at',
  jewellery:
    'id sku barcode name category metal purity gross stone deductions fine cost price huid supplier_id photo location notes status created_at',
  raw_stock: 'id metal purity grade fine cost',
  jobs: 'id party_id name metal expected fine cost status created_at',
  orders:
    'id party_id name metal purity weight rate making expected status karigar_id notes credit created_at photo rate_terms advance_fine advance_value advance_purity',
  journal_lines: 'id transaction_id account amount party_id',
  metal_lines: 'id transaction_id metal account party_id fine',
  inventory_movements:
    'id transaction_id item_id lot_id job_id fine cost before_status after_status',
  supplier_invoices: 'party_id number transaction_id',
  audit: 'id action entity created_at',
  drafts: 'id type date party_id data updated_at',
} as const
type Scalar = string | number | null
type Archive = {
  schema: 1 | 2 | 3
  createdAt: string
  mode: string
  revision?: number
  rows: Record<string, Scalar[][]>
}
export async function pack(env: Env) {
  const keys = Object.entries(tables)
  const selects = keys.map(([name, columns]) =>
    env.DB.prepare(
      'SELECT ' +
        columns.replaceAll(' ', ',') +
        ' FROM ' +
        name +
        ' ORDER BY rowid',
    ),
  )
  const result = await env.DB.batch<Record<string, Scalar>>([
    ...selects,
    env.DB.prepare('SELECT revision FROM business_revision WHERE id=1'),
  ])
  const rows = Object.fromEntries(
    keys.map(([name, columns], index) => [
      name,
      result[index].results.map((row) =>
        columns.split(' ').map((column) => row[column]),
      ),
    ]),
  )
  return JSON.stringify({
    schema: 3,
    createdAt: new Date().toISOString(),
    mode: env.DEMO,
    revision: Number(result[keys.length].results[0].revision),
    rows,
  } satisfies Archive)
}
async function read(env: Env, key: string, hash?: string) {
  const object = await storage(env.DB).get(key)
  if (!object) throw new Error('Backup file unavailable')
  const contents = await object.text()
  if ((await sha(contents)) !== (hash ?? object.customMetadata?.sha256))
    throw new Error('Backup integrity check failed')
  return contents
}
export async function makeBackup(env: Env, requireCurrent = false) {
  const contents = await pack(env),
    id = crypto.randomUUID(),
    digest = await sha(contents)
  const revision = Number((JSON.parse(contents) as Archive).revision)
  await storage(env.DB).put('backup/' + id, contents, {
    customMetadata: { sha256: digest },
  })
  try {
    await env.DB.batch([
      ...(requireCurrent ? [assertRevision(env, revision)] : []),
      env.DB.prepare('INSERT INTO backups(id,sha256,bytes) VALUES(?,?,?)').bind(
        id,
        digest,
        new TextEncoder().encode(contents).length,
      ),
      env.DB.prepare('INSERT INTO audit(action,entity) VALUES(?,?)').bind(
        'Created backup',
        id,
      ),
      ...(requireCurrent ? [env.DB.prepare('DELETE FROM guards')] : []),
    ])
  } catch (error) {
    await storage(env.DB).delete('backup/' + id)
    if (requireCurrent && /CHECK/.test(String(error)))
      throw new Error(
        'Business records changed during the pre-restore backup. Retry the restore.',
      )
    throw error
  }
  return { id, revision: revision + 1 }
}
export async function backupFile(env: Env, id: string) {
  const [record] = await all<{ sha256: string }>(
    env.DB,
    'SELECT sha256 FROM backups WHERE id=?',
    id,
  )
  if (!record) throw new Error('Backup unavailable')
  return read(env, 'backup/' + id, record.sha256)
}
function unpack(env: Env, archive: Archive) {
  if (
    ![1, 2, 3].includes(archive.schema) ||
    archive.mode !== env.DEMO ||
    !archive.rows
  )
    throw new Error('Backup schema or environment does not match')
  const inserts: D1PreparedStatement[] = []
  for (const [name, columns] of Object.entries(tables)) {
    const source = archive.rows[name]
    const rows =
      archive.schema === 1 && name === 'drafts'
        ? []
        : archive.schema < 3 && name === 'orders'
          ? source?.map((row) => [
              ...row,
              ...(archive.schema === 1 ? ['', ''] : []),
              0,
              0,
              999,
            ])
          : source
    const fields = columns.split(' ')
    if (
      !Array.isArray(rows) ||
      !rows.every(
        (row) =>
          Array.isArray(row) &&
          row.length === fields.length &&
          row.every(
            (v) =>
              v === null || typeof v === 'string' || Number.isSafeInteger(v),
          ),
      )
    )
      throw new Error('Backup contains invalid rows')
    const encoded = JSON.stringify(rows)
    if (new TextEncoder().encode(encoded).length > 1900000)
      throw new Error('Archive exceeds the per-table online restore size limit')
    if (rows.length)
      inserts.push(
        env.DB.prepare(
          'INSERT INTO ' +
            name +
            '(' +
            fields.join(',') +
            ') SELECT ' +
            fields
              .map((_, i) => "json_extract(value, '$[" + i + "]')")
              .join(',') +
            ' FROM json_each(?) ORDER BY CAST(key AS INTEGER)',
        ).bind(encoded),
      )
  }
  return inserts
}
const noRows = (env: Env, sql: string, args: unknown[] = []) =>
  env.DB.prepare(
    'INSERT INTO guards VALUES(CASE WHEN NOT EXISTS(' +
      sql +
      ') THEN 1 ELSE 0 END)',
  ).bind(...args)
const assertRevision = (env: Env, revision: number) =>
  noRows(env, 'SELECT 1 FROM business_revision WHERE id=1 AND revision<>?', [
    revision,
  ])
const checkJournals = (env: Env) => [
  noRows(
    env,
    'SELECT 1 FROM journal_lines GROUP BY transaction_id HAVING SUM(amount)<>0',
  ),
  noRows(
    env,
    'SELECT 1 FROM metal_lines GROUP BY transaction_id,metal HAVING SUM(fine)<>0',
  ),
  env.DB.prepare('DELETE FROM guards'),
]

export async function initializeDemo(env: Env) {
  if (env.DEMO !== 'true') throw new Error('Demo initialization is unavailable')
  const current = DAY()
  const base = fixture.createdAt.slice(0, 10)
  const difference = Date.parse(current) - Date.parse(base)
  const shift = (value: Scalar): Scalar => {
    if (typeof value !== 'string') return value
    return value.replace(/^(\d{4}-\d{2}-\d{2})(?=$|T)/, (match) =>
      new Date(Date.parse(match) + difference).toISOString().slice(0, 10),
    )
  }
  const rows = Object.fromEntries(
    Object.entries(fixture.rows).map(([name, items]) => [
      name,
      (items as Scalar[][]).map((row) => row.map(shift)),
    ]),
  )
  const references = new Map<string, string>()
  for (const row of rows.transactions) {
    const original = String(row[1])
    const shifted = original.replace(
      /-\d{6}-/,
      '-' + String(row[3]).replaceAll('-', '').slice(2) + '-',
    )
    references.set(original, shifted)
    row[1] = shifted
    const payload = JSON.parse(String(row[8]))
    if (typeof payload.expected === 'string')
      payload.expected = shift(payload.expected)
    if (typeof payload.request?.expected === 'string')
      payload.request.expected = shift(payload.request.expected)
    row[8] = JSON.stringify(payload)
  }
  for (const row of rows.audit)
    row[2] = references.get(String(row[2])) ?? row[2]
  rows.settings.push(['demoInitialized', 'true'])
  const archive: Archive = {
    schema: 3,
    mode: 'true',
    createdAt: new Date().toISOString(),
    rows,
  }
  const started = await env.DB.prepare(
    "SELECT value FROM settings WHERE key='demoInitialized'",
  ).first()
  if (!started) {
    try {
      await env.DB.batch([
        noRows(env, 'SELECT 1 FROM transactions'),
        ...unpack(env, archive),
        ...checkJournals(env),
      ])
    } catch (error) {
      const concurrent = await env.DB.prepare(
        "SELECT value FROM settings WHERE key='demoInitialized'",
      ).first()
      if (!concurrent) throw error
    }
  }
  // Preserve the exact dates of the successful seed even if upload is retried later.
  const contents = await pack(env)
  await storage(env.DB).put('demo/original', contents, {
    customMetadata: { sha256: await sha(contents) },
    onlyIf: { etagDoesNotMatch: '*' },
  })
}
export async function restore(env: Env, id: string) {
  const demo = id === 'demo'
  if (demo && env.DEMO !== 'true') throw new Error('Demo reset is unavailable')
  const archive = JSON.parse(
    demo ? await read(env, 'demo/original') : await backupFile(env, id),
  ) as Archive
  const inserts = unpack(env, archive)
  const before = demo ? null : await makeBackup(env, true)
  try {
    await env.DB.batch([
      ...(before ? [assertRevision(env, before.revision)] : []),
      ...Object.keys(tables)
        .reverse()
        .map((name) => env.DB.prepare('DELETE FROM ' + name)),
      ...inserts,
      ...checkJournals(env),
      env.DB.prepare('INSERT INTO audit(action,entity) VALUES(?,?)').bind(
        demo ? 'Reset demo data' : 'Restored backup',
        id,
      ),
    ])
  } catch (error) {
    if (before && /CHECK/.test(String(error)))
      throw new Error(
        'Restore was blocked by a concurrent edit or an invalid archive. Current records are intact.',
      )
    throw error
  }
  return { restored: true }
}
