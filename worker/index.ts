import { storage } from './storage'
import { z, ZodError } from 'zod'
import {
  login,
  logout,
  session,
  setupAvailable,
  setupOwner,
  recoveryConfigured,
  setRecoveryKey,
  resetPassword,
  type Env,
} from './auth'

import {
  backupFile,
  initializeDemo,
  makeBackup,
  restore,
} from './backup'


import {
  snapshot,
  gstReport,
  accountingRegister,
  registerKinds,
} from './data'


import {
  all,
  DAY,
  entryInput,
  post,
  reverse,
  settings,
  settingsDefaults,
} from './engine'

import { decimal } from './math'

const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'same-origin',
  'X-Frame-Options': 'DENY',
}

const json = (
  data: unknown,
  status = 200,
  extra: Record<string, string> = {},
) =>
  Response.json(data, {
    status,
    headers: { ...headers, ...extra },
  })

const fail = (error: unknown) => {
  if (error instanceof ZodError)
    return json(
      {
        error: error.issues
          .map(
            (issue) =>
              issue.path.join('.') +
              ': ' +
              issue.message,
          )
          .join(' · '),
      },
      400,
    )

  const message =
    error instanceof Error
      ? error.message
      : String(error)

  if (/D1_ERROR|D1_EXEC_ERROR/.test(message)) {
    console.error(message)

    return json(
      {
        error:
          'The database could not complete this operation.',
      },
      409,
    )
  }

  return json({ error: message }, 400)
}

const bytesUpTo = async (
  request: Request,
  max: number,
) => {
  const reader = request.body?.getReader()
  const chunks: Uint8Array[] = []
  let size = 0

  if (reader) {
    try {
      while (true) {
        const result = await reader.read()

        if (result.done) break

        size += result.value.byteLength

        if (size > max) {
          await reader.cancel()
          throw new Error('Request is too large')
        }

        chunks.push(result.value)
      }
    } finally {
      reader.releaseLock()
    }
  }

  const bytes = new Uint8Array(size)
  let position = 0

  for (const chunk of chunks) {
    bytes.set(chunk, position)
    position += chunk.byteLength
  }

  return bytes
}

const readBody = async (request: Request) => {
  if (
    !request.headers
      .get('Content-Type')
      ?.includes('application/json')
  )
    throw new Error('JSON is required')

  return JSON.parse(
    new TextDecoder().decode(
      await bytesUpTo(request, 120000),
    ),
  )
}

let setup: Promise<void> | undefined

async function prepareDemo(env: Env) {
  if (
    env.DEMO !== 'true' ||
    (await storage(env.DB).head('demo/original'))
  )
    return

  setup ??= initializeDemo(env).finally(() => {
    setup = undefined
  })

  return setup
}

export default {
  async fetch(request: Request, env: Env) {
    const url = new URL(request.url),
      path = url.pathname.replace(/\/$/, '')

    // Serve application assets.

    if (!path.startsWith('/api/')) {
      const response =
        await env.ASSETS.fetch(request)

      const secured = new Headers(
        response.headers,
      )

      for (const [key, value] of Object.entries(
        headers,
      ))
        if (key !== 'Cache-Control')
          secured.set(key, value)

      secured.set(
        'Content-Security-Policy',
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; object-src 'none'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
      )

      return new Response(response.body, {
        status: response.status,
        headers: secured,
      })
    }

    try {
      // Protect requests against invalid origins.

      if (
        request.method !== 'GET' &&
        request.headers.get('Origin') !==
          url.origin &&
        !(
          env.LOCAL_DEMO === 'true' &&
          request.headers.get('Origin') === null
        )
      )
        return json(
          { error: 'Request origin rejected' },
          403,
        )

      // Environment information.

      if (
        path === '/api/environment' &&
        request.method === 'GET'
      )
        return json({
          demo: env.DEMO === 'true',
          local: env.LOCAL_DEMO === 'true',
        })

      
      // Check owner setup status.

      if (
        path === '/api/setup-status' &&
        request.method === 'GET'
      ) {
        return json({
          required: await setupAvailable(env),
          requiresCode: env.DEMO !== 'true',
        })
      }

      // Initial owner account setup.

      if (
        path === '/api/setup' &&
        request.method === 'POST'
      ) {
        const {
          username,
          password,
          confirmPassword,
          setupKey,
        } = z
          .object({
            username: z
              .string()
              .trim()
              .min(3)
              .max(32),

            password: z
              .string()
              .min(8)
              .max(128),

            confirmPassword: z
              .string()
              .min(8)
              .max(128),

            setupKey: z
              .string()
              .trim()
              .max(128)
              .optional(),
          })
          .parse(await readBody(request))

        if (password !== confirmPassword) {
          throw new Error(
            'Passwords do not match.',
          )
        }

        const cookie = await setupOwner(
          request,
          env,
          username,
          password,
          setupKey,
        )

        return json(
          {
            username,
            ok: true,
          },
          201,
          { 'Set-Cookie': cookie },
        )
      }


      // Owner login.

      if (
        path === '/api/login' &&
        request.method === 'POST'
      ) {
        const { username, password } = z
          .object({
            username: z
              .string()
              .trim()
              .min(1)
              .max(120),

            password: z
              .string()
              .min(1)
              .max(128),
          })
          .parse(await readBody(request))

        const cookie = await login(
          request,
          env,
          username,
          password,
        )

        return json(
          { username },
          200,
          { 'Set-Cookie': cookie },
        )
      }

      // NEW: Forgot Password.
      // Public endpoint protected by recovery key
      // verification and rate limiting in auth.ts.

      if (
        path === '/api/password-reset' &&
        request.method === 'POST'
      ) {
        const {
          username,
          recoveryKey,
          newPassword,
          confirmPassword,
        } = z
          .object({
            username: z
              .string()
              .trim()
              .min(1)
              .max(128),

            recoveryKey: z
              .string()
              .min(8)
              .max(128),

            newPassword: z
              .string()
              .min(8)
              .max(128),

            confirmPassword: z
              .string()
              .min(8)
              .max(128),
          })
          .parse(await readBody(request))

        if (newPassword !== confirmPassword) {
          throw new Error(
            'Passwords do not match.',
          )
        }

        if (newPassword === recoveryKey) {
          throw new Error(
            'Password must be different from your recovery key.',
          )
        }

        const cookie = await resetPassword(
          request,
          env,
          username,
          recoveryKey,
          newPassword,
        )

        return json(
          {
            ok: true,
            message:
              'Password reset successfully. Please sign in with your new password.',
          },
          200,
          { 'Set-Cookie': cookie },
        )
      }

      // All remaining APIs require authentication.

      const owner = await session(request, env)

      if (!owner)
        return json(
          { error: 'Please sign in.' },
          401,
        )

      // Current authenticated session.

      if (
        path === '/api/session' &&
        request.method === 'GET'
      )
        return json(owner)

      // Owner logout.

      if (
        path === '/api/logout' &&
        request.method === 'POST'
      )
        return json({ ok: true }, 200, {
          'Set-Cookie': await logout(
            request,
            env,
          ),
        })

      // NEW: Check recovery key status.
      // Only accessible to authenticated owner.

      if (
        path === '/api/recovery-status' &&
        request.method === 'GET'
      ) {
        return json({
          configured:
            await recoveryConfigured(env),
        })
      }

      // NEW: Configure manually selected recovery key.
      // Requires authenticated owner and current password.

      if (
        path === '/api/recovery-key' &&
        request.method === 'POST'
      ) {
        const {
          currentPassword,
          recoveryKey,
          confirmRecoveryKey,
        } = z
          .object({
            currentPassword: z
              .string()
              .min(8)
              .max(128),

            recoveryKey: z
              .string()
              .min(8)
              .max(128),

            confirmRecoveryKey: z
              .string()
              .min(8)
              .max(128),
          })
          .parse(await readBody(request))

        if (
          recoveryKey !== confirmRecoveryKey
        ) {
          throw new Error(
            'Recovery keys do not match.',
          )
        }

        if (recoveryKey === currentPassword) {
          throw new Error(
            'Recovery key must be different from your password.',
          )
        }

        const result = await setRecoveryKey(
          request,
          env,
          currentPassword,
          recoveryKey,
        )

        return json({
          ...result,
          ok: true,
          configured: true,
        })
      }

      // Prepare existing demo environment.

      await prepareDemo(env)

      // Dashboard snapshot.

      if (
        path === '/api/snapshot' &&
        request.method === 'GET'
      ) {
        const from = z.iso
          .date()
          .parse(
            url.searchParams.get('from') ||
              DAY().replace(
                /-\d\d-\d\d$/,
                '-01-01',
              ),
          )

        const to = z.iso
          .date()
          .parse(
            url.searchParams.get('to') || DAY(),
          )

        if (from > to)
          throw new Error(
            'Start date must be before end date',
          )

        return json(
          await snapshot(env.DB, from, to),
        )
      }

      
      // Paginated GST reports.

      if (
        path === '/api/gst-report' &&
        request.method === 'GET'
      ) {
        const from = z.iso
          .date()
          .parse(
            url.searchParams.get('from') ||
              DAY().replace(
                /-\d\d-\d\d$/,
                '-01-01',
              ),
          )

        const to = z.iso
          .date()
          .parse(
            url.searchParams.get('to') ||
              DAY(),
          )

        if (from > to)
          throw new Error(
            'Start date must be before end date',
          )

        const options = z
          .object({
            limit: z.coerce
              .number()
              .int()
              .min(1)
              .max(500),

            offset: z.coerce
              .number()
              .int()
              .min(0)
              .max(Number.MAX_SAFE_INTEGER),

            type: z
              .enum(['sale', 'purchase'])
              .optional(),

            taxMode: z
              .enum([
                'GST',
                'Non-GST',
                'Historical',
              ])
              .optional(),

            search: z
              .string()
              .trim()
              .max(250)
              .optional(),
          })
          .parse({
            limit:
              url.searchParams.get('limit') ||
              '25',

            offset:
              url.searchParams.get('offset') ||
              '0',

            type:
              url.searchParams.get('type') ||
              undefined,

            taxMode:
              url.searchParams.get('taxMode') ||
              undefined,

            search:
              url.searchParams.get('search') ||
              undefined,
          })

        return json(
          await gstReport(
            env.DB,
            from,
            to,
            options,
          ),
        )
      }

      
      // Paginated accounting registers.

      if (
        path === '/api/accounting-register' &&
        request.method === 'GET'
      ) {
        const from = z.iso
          .date()
          .parse(
            url.searchParams.get('from') ||
              DAY().replace(
                /-\d\d-\d\d$/,
                '-01-01',
              ),
          )

        const to = z.iso
          .date()
          .parse(
            url.searchParams.get('to') ||
              DAY(),
          )

        if (from > to)
          throw new Error(
            'Start date must be before end date',
          )

        const options = z
          .object({
            kind: z.enum(registerKinds),

            limit: z.coerce
              .number()
              .int()
              .min(1)
              .max(500),

            offset: z.coerce
              .number()
              .int()
              .min(0)
              .max(Number.MAX_SAFE_INTEGER),

            search: z
              .string()
              .trim()
              .max(250)
              .optional(),

            type: z
              .string()
              .trim()
              .max(50)
              .optional(),
          })
          .parse({
            kind:
              url.searchParams.get('kind') ||
              'history',

            limit:
              url.searchParams.get('limit') ||
              '25',

            offset:
              url.searchParams.get('offset') ||
              '0',

            search:
              url.searchParams.get('search') ||
              undefined,

            type:
              url.searchParams.get('type') ||
              undefined,
          })

        return json(
          await accountingRegister(
            env.DB,
            from,
            to,
            options,
          ),
        )
      }

      // Save transaction draft.



      if (
        path === '/api/drafts' &&
        request.method === 'POST'
      ) {
        const entry = entryInput.parse(
          await readBody(request),
        )

        await env.DB.prepare(
          `INSERT INTO drafts(id,type,date,party_id,data)
          SELECT ?,?,?,?,?
          WHERE NOT EXISTS(
            SELECT 1 FROM transactions WHERE id=?
          )
          ON CONFLICT(id) DO UPDATE SET
          type=excluded.type,
          date=excluded.date,
          party_id=excluded.party_id,
          data=excluded.data,
          updated_at=CURRENT_TIMESTAMP`,
        )
          .bind(
            entry.id,
            entry.type,
            entry.date ?? DAY(),
            entry.party ?? null,
            JSON.stringify(entry.fields),
            entry.id,
          )
          .run()

        return json({ id: entry.id })
      }

      // Delete draft.

      if (
        path === '/api/drafts/delete' &&
        request.method === 'POST'
      ) {
        const { id } = z
          .object({
            id: z.string().uuid(),
          })
          .parse(await readBody(request))

        await env.DB.prepare(
          'DELETE FROM drafts WHERE id=?',
        )
          .bind(id)
          .run()

        return json({ ok: true })
      }

      // Retrieve draft.

      if (
        path.startsWith('/api/drafts/') &&
        request.method === 'GET'
      ) {
        const id = z
          .string()
          .uuid()
          .parse(path.split('/')[3])

        const [draft] = await all<{
          data: string
        }>(
          env.DB,
          'SELECT * FROM drafts WHERE id=?',
          id,
        )

        if (!draft)
          return json(
            { error: 'Draft unavailable' },
            404,
          )

        return json({
          ...draft,
          fields: JSON.parse(draft.data),
        })
      }

      // Post transaction.

      if (
        path === '/api/transactions' &&
        request.method === 'POST'
      )
        return json(
          await post(
            env.DB,
            await readBody(request),
          ),
          201,
        )

      // Retrieve transaction.

      if (
        path.startsWith('/api/transactions/') &&
        request.method === 'GET'
      ) {
        const id = z
          .string()
          .uuid()
          .parse(path.split('/')[3])

        const [record] = await all<{
          data: string
        }>(
          env.DB,
          
          `SELECT t.*, p.name AS party,
          p.phone AS party_phone,
          EXISTS (
            SELECT 1 FROM transactions r
            WHERE r.reverses = t.id
          ) AS is_reversed

          FROM transactions t
          LEFT JOIN parties p ON p.id=t.party_id
          WHERE t.id=?`,
          id,
        )

        if (!record)
          return json(
            {
              error:
                'Transaction unavailable',
            },
            404,
          )

        return json({
          ...record,
          data: JSON.parse(record.data),
        })
      }

      // Reverse transaction.

      if (
        path === '/api/reverse' &&
        request.method === 'POST'
      ) {
        const { id, reason } = z
          .object({
            id: z.string().uuid(),
            reason: z.string().min(4),
          })
          .parse(await readBody(request))

        return json(
          await reverse(env.DB, id, reason),
        )
      }

      // Party transaction history.

      if (
        path === '/api/party-history' &&
        request.method === 'GET'
      ) {
        const id = z
          .string()
          .uuid()
          .parse(url.searchParams.get('id'))

        const from = z.iso
          .date()
          .parse(url.searchParams.get('from'))

        const to = z.iso
          .date()
          .parse(url.searchParams.get('to'))

        
        return json(
          await all(
            env.DB,
            `SELECT
              t.id,
              t.date,
              t.reference,
              t.description,

              COALESCE(
                (SELECT SUM(j.amount)
                 FROM journal_lines j
                 WHERE j.transaction_id=t.id
                 AND j.party_id=?
                 AND j.account IN
                   ('ar','ap','advance')),0
              ) AS money,

              COALESCE(
                (SELECT SUM(m.fine)
                 FROM metal_lines m
                 WHERE m.transaction_id=t.id
                 AND m.party_id=?
                 AND m.metal='Gold'
                 AND m.account IN
                   ('party','wip','order-party')),0
              ) AS gold,

              COALESCE(
                (SELECT SUM(m.fine)
                 FROM metal_lines m
                 WHERE m.transaction_id=t.id
                 AND m.party_id=?
                 AND m.metal='Silver'
                 AND m.account IN
                   ('party','wip','order-party')),0
              ) AS silver

            FROM transactions t

            WHERE t.date BETWEEN ? AND ?

            AND (
              t.party_id=?

              OR EXISTS (
                SELECT 1
                FROM journal_lines j
                WHERE j.transaction_id=t.id
                AND j.party_id=?
              )

              OR EXISTS (
                SELECT 1
                FROM metal_lines m
                WHERE m.transaction_id=t.id
                AND m.party_id=?
              )
            )

            ORDER BY t.date,t.rowid`,

            id,
            id,
            id,
            from,
            to,
            id,
            id,
            id,
          ),
        )

      }

      // Create or update party.

      if (
        path === '/api/parties' &&
        request.method === 'POST'
      ) {
        const small = z
          .string()
          .trim()
          .max(250)
          .default('')

        const p = z
          .object({
            id: z.string().uuid().optional(),

            name: z
              .string()
              .trim()
              .min(2)
              .max(120),

            type: z.enum([
              'customer',
              'supplier',
              'karigar',
            ]),

            phone: small,
            email: small,
            address: small,
            gstin: small,
            notes: small,
          })
          .parse(await readBody(request))

        const id =
          p.id ?? crypto.randomUUID()

        await env.DB.batch([
          env.DB.prepare(
            `INSERT INTO parties
            (id,name,type,phone,email,address,gstin,notes)
            VALUES(?,?,?,?,?,?,?,?)
            ON CONFLICT(id) DO UPDATE SET
            name=excluded.name,
            phone=excluded.phone,
            email=excluded.email,
            address=excluded.address,
            gstin=excluded.gstin,
            notes=excluded.notes`,
          ).bind(
            id,
            p.name,
            p.type,
            p.phone,
            p.email,
            p.address,
            p.gstin,
            p.notes,
          ),

          env.DB.prepare(
            'INSERT INTO audit(action,entity) VALUES(?,?)',
          ).bind(
            p.id
              ? 'Updated party'
              : 'Created party',
            p.name,
          ),
        ])

        return json({ id })
      }

      // Update metal rates.

      if (
        path === '/api/rates' &&
        request.method === 'POST'
      ) {
        const body = z
          .object({
            gold: z.string(),
            silver: z.string(),

            gold_basis: z.coerce
              .number()
              .int()
              .min(1)
              .max(1000),

            silver_basis: z.coerce
              .number()
              .int()
              .min(1)
              .max(1000),

            effective_at: z.iso.datetime(),
          })
          .parse(await readBody(request))

        const id = crypto.randomUUID()

        await env.DB.batch([
          env.DB.prepare(
            'INSERT INTO rates VALUES(?,?,?,?,?,?)',
          ).bind(
            id,
            body.effective_at,
            decimal(body.gold, 2),
            decimal(body.silver, 2),
            body.gold_basis,
            body.silver_basis,
          ),

          env.DB.prepare(
            'INSERT INTO audit(action,entity) VALUES(?,?)',
          ).bind('Updated rate', id),
        ])

        return json({ id })
      }

      // Business settings.

      if (
        path === '/api/settings' &&
        request.method === 'POST'
      ) {
        const raw = z
          .record(
            z.string(),
            z.string().trim().max(500),
          )
          .parse(await readBody(request))

        if (
          raw.logo &&
          !/^\/api\/photo\/[0-9a-f-]{36}$/i.test(
            raw.logo,
          )
        )
          throw new Error(
            'Upload an invoice logo',
          )

        const values = Object.entries(
          raw,
        ).filter(([key]) =>
          Object.hasOwn(settingsDefaults, key),
        )

        if (
          raw.state !== undefined &&
          !/^\d{2}$/.test(raw.state)
        )
          throw new Error(
            'Enter the two-digit GST state code',
          )

        if (
          raw.gst !== undefined &&
          decimal(raw.gst, 2) > 10000
        )
          throw new Error(
            'Invalid default GST rate',
          )

        if (
          raw.backupHour !== undefined &&
          raw.backupHour !== '' &&
          !/^(?:\d|1\d|2[0-3])$/.test(
            raw.backupHour,
          )
        )
          throw new Error(
            'Backup hour must be 0–23 IST',
          )

        await env.DB.batch([
          ...values.map(([key, value]) =>
            env.DB.prepare(
              `INSERT INTO settings VALUES(?,?)
              ON CONFLICT(key) DO UPDATE SET
              value=excluded.value`,
            ).bind(key, value),
          ),

          env.DB.prepare(
            'INSERT INTO audit(action,entity) VALUES(?,?)',
          ).bind(
            'Updated settings',
            'Business profile',
          ),
        ])

        return json({ ok: true })
      }

      // Upload photo to D1 storage.

      if (
        path === '/api/photo' &&
        request.method === 'POST'
      ) {
        const type =
          request.headers.get('Content-Type') ??
          ''

        const bytes = await bytesUpTo(
          request,
          3000000,
        )

        const png =
          type === 'image/png' &&
          bytes[0] === 137 &&
          bytes[1] === 80 &&
          bytes[2] === 78 &&
          bytes[3] === 71

        const jpg =
          type === 'image/jpeg' &&
          bytes[0] === 255 &&
          bytes[1] === 216 &&
          bytes[2] === 255

        const webp =
          type === 'image/webp' &&
          new TextDecoder().decode(
            bytes.slice(8, 12),
          ) === 'WEBP'

        if (!(png || jpg || webp))
          throw new Error(
            'Choose a PNG, JPEG or WebP image under 3 MB',
          )

        const id = crypto.randomUUID()

        await storage(env.DB).put(
          'photo/' + id,
          bytes,
          {
            httpMetadata: {
              contentType: type,
            },
          },
        )

        return json({
          url: '/api/photo/' + id,
        })
      }

      // Retrieve photo from D1 storage.

      if (
        path.startsWith('/api/photo/') &&
        request.method === 'GET'
      ) {
        const id = z
          .string()
          .uuid()
          .parse(path.split('/')[3])

        const object = await storage(
          env.DB,
        ).get('photo/' + id)

        return object
          ? new Response(object.body, {
              headers: {
                ...headers,

                'Content-Type':
                  object.httpMetadata
                    ?.contentType ??
                  'application/octet-stream',
              },
            })
          : json(
              { error: 'Photo unavailable' },
              404,
            )
      }

      // Create backup.

      if (
        path === '/api/backups' &&
        request.method === 'POST'
      )
        return json(
          await makeBackup(env),
          201,
        )

      // Download backup.

      if (
        path.startsWith('/api/backups/') &&
        request.method === 'GET'
      ) {
        const id = z
          .string()
          .uuid()
          .parse(path.split('/')[3])

        return new Response(
          await backupFile(env, id),
          {
            headers: {
              ...headers,

              'Content-Type':
                'application/json',

              'Content-Disposition':
                'attachment; filename="soni-' +
                id +
                '.json"',
            },
          },
        )
      }

      // Restore backup.

      if (
        path === '/api/restore' &&
        request.method === 'POST'
      ) {
        const { id } = z
          .object({
            id: z.string().uuid(),
            confirm: z.literal('RESTORE'),
          })
          .parse(await readBody(request))

        return json(await restore(env, id))
      }

      // Reset existing demo data.

      if (
        path === '/api/demo-reset' &&
        env.DEMO === 'true' &&
        request.method === 'POST'
      ) {
        z.object({
          confirm: z.literal('RESET DEMO'),
        }).parse(await readBody(request))

        return json(
          await restore(env, 'demo'),
        )
      }

      return json(
        { error: 'Resource unavailable' },
        404,
      )
    } catch (error) {
      return fail(error)
    }
  },

  // Scheduled automatic backup.

  async scheduled(
    event: ScheduledController,
    env: Env,
  ) {
    const config = await settings(env.DB)

    const localHour = Number(
      new Intl.DateTimeFormat('en-GB', {
        timeZone: 'Asia/Kolkata',
        hour: '2-digit',
        hourCycle: 'h23',
      }).format(event.scheduledTime),
    )

    if (
      config.backupHour !== '' &&
      Number(config.backupHour) === localHour
    )
      await makeBackup(env)
  },
}
