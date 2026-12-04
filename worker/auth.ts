export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  DEMO: string
  OWNER_USER?: string
  OWNER_PASSWORD?: string
  LOCAL_DEMO?: string
}

const utf8 = new TextEncoder()

const MIN_PASSWORD_LENGTH = 8
const MIN_RECOVERY_LENGTH = 8
const MAX_LENGTH = 128

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(
    bytes instanceof Uint8Array
      ? bytes
      : new Uint8Array(bytes),
    (b) => b.toString(16).padStart(2, '0'),
  ).join('')

export const sha = async (input: string) =>
  hex(
    await crypto.subtle.digest(
      'SHA-256',
      utf8.encode(input),
    ),
  )

const random = () =>
  hex(crypto.getRandomValues(new Uint8Array(32)))

// Secure password hashing.
// Preserves compatibility with existing accounts.

async function hashPassword(
  password: string,
  salt: string,
) {
  const key = await crypto.subtle.importKey(
    'raw',
    utf8.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )

  let hash = await crypto.subtle.deriveBits(
    {
      name: 'PBKDF2',
      hash: 'SHA-256',
      iterations: 100000,
      salt: utf8.encode(salt),
    },
    key,
    256,
  )

  for (let round = 1; round < 6; round++) {
    const next = await crypto.subtle.importKey(
      'raw',
      hash,
      'PBKDF2',
      false,
      ['deriveBits'],
    )

    hash = await crypto.subtle.deriveBits(
      {
        name: 'PBKDF2',
        hash: 'SHA-256',
        iterations: 100000,
        salt: utf8.encode(salt + ':' + round),
      },
      next,
      256,
    )
  }

  return hex(hash)
}

const safeEqual = (a: string, b: string) => {
  let difference = a.length ^ b.length

  for (let i = 0; i < a.length; i++) {
    difference |=
      a.charCodeAt(i) ^ (b.charCodeAt(i) || 0)
  }

  return difference === 0
}

async function createHash(value: string) {
  const salt = random()
  const hash = await hashPassword(value, salt)

  return salt + ':' + hash
}

async function verifyHash(
  value: string,
  stored: string,
) {
  if (!/^[a-f0-9]{64}:[a-f0-9]{64}$/.test(stored)) {
    return false
  }

  const [salt, expected] = stored.split(':')

  return safeEqual(
    await hashPassword(value, salt),
    expected,
  )
}

// Credential validation.

function validatePassword(password: string) {
  if (
    typeof password !== 'string' ||
    password.length < MIN_PASSWORD_LENGTH ||
    password.length > MAX_LENGTH
  ) {
    throw new Error(
      'Password must contain 8 to 128 characters.',
    )
  }
}

function validateRecoveryKey(recoveryKey: string) {
  if (
    typeof recoveryKey !== 'string' ||
    recoveryKey.length < MIN_RECOVERY_LENGTH ||
    recoveryKey.length > MAX_LENGTH ||
    recoveryKey !== recoveryKey.trim()
  ) {
    throw new Error(
      'Recovery key must contain 8 to 128 characters without leading or trailing spaces.',
    )
  }
}

// Session cookie management.

const getToken = (request: Request) =>
  request.headers
    .get('Cookie')
    ?.split(';')
    .map((x) => x.trim())
    .find((x) => x.startsWith('soni_session='))
    ?.slice(13)

const cookie = (
  request: Request,
  env: Env,
  value: string,
  max: number,
) => {
  const secure =
    new URL(request.url).protocol === 'https:' ||
    env.LOCAL_DEMO !== 'true'

  return (
    'soni_session=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    max +
    (secure ? '; Secure' : '')
  )
}

// Login and password recovery rate limiting.

async function checkRateLimit(
  request: Request,
  env: Env,
  scope = 'login',
) {
  const address =
    request.headers.get('CF-Connecting-IP') ||
    'local'

  const ip = await sha(
    scope === 'login'
      ? address
      : scope + ':' + address,
  )

  const now = Date.now()

  const limit = await env.DB.prepare(
    `INSERT INTO login_limits VALUES(?,1,?)
    ON CONFLICT(key) DO UPDATE SET
    attempts=CASE
      WHEN expires_at<=? THEN 1
      ELSE attempts+1
    END,
    expires_at=CASE
      WHEN expires_at<=? THEN excluded.expires_at
      ELSE expires_at
    END RETURNING attempts`,
  )
    .bind(ip, now + 900000, now, now)
    .first<number>('attempts')

  const maximum = scope === 'login' ? 8 : 5

  if ((limit ?? 0) > maximum) {
    throw new Error(
      'Too many attempts. Try again in 15 minutes.',
    )
  }

  return { ip, now }
}

// Create authenticated owner session.

async function createSession(
  request: Request,
  env: Env,
  ip: string,
  now: number,
  expectedPasswordHash: string,
) {
  const token = random()

  const results = await env.DB.batch([
    env.DB.prepare(
      `INSERT INTO sessions
      (token_hash,user_id,expires_at)
      SELECT ?,id,?
      FROM users
      WHERE id=1 AND password_hash=?`,
    ).bind(
      await sha(token),
      now + 28800000,
      expectedPasswordHash,
    ),

    env.DB.prepare(
      'DELETE FROM login_limits WHERE key=? OR expires_at<=?',
    ).bind(ip, now),

    env.DB.prepare(
      'DELETE FROM sessions WHERE expires_at<=?',
    ).bind(now),
  ])

  if (results[0].meta.changes !== 1) {
    throw new Error(
      'Account credentials changed. Please sign in again.',
    )
  }

  return cookie(
    request,
    env,
    token,
    28800,
  )
}


export async function setupRequired(env: Env) {
  const owner = await env.DB.prepare(
    'SELECT id FROM users WHERE id=1',
  ).first()

  return !owner
}

export async function setupAvailable(env: Env) {
  if (!(await setupRequired(env))) {
    return false
  }

  if (env.DEMO === 'true') {
    return true
  }

  const activation = await env.DB.prepare(
    `SELECT id FROM owner_setup
     WHERE id=1 AND expires_at>?`,
  )
    .bind(Date.now())
    .first()

  return Boolean(activation)
}

export async function setupOwner(
  request: Request,
  env: Env,
  username: string,
  password: string,
  setupKey?: string,
) {
  const { ip, now } =
    await checkRateLimit(request, env)

  if (!(await setupRequired(env))) {
    throw new Error(
      'Owner account already exists. Please sign in.',
    )
  }

  const production = env.DEMO !== 'true'

  let activationCode = ''

  if (production) {
    const activation = await env.DB.prepare(
      `SELECT setup_code, expires_at
       FROM owner_setup WHERE id=1`,
    ).first<{
      setup_code: string
      expires_at: number
    }>()

    activationCode = String(
      setupKey ?? '',
    ).trim()

    if (
      !activation ||
      activation.expires_at <= Date.now() ||
      !safeEqual(
        activation.setup_code,
        activationCode,
      )
    ) {
      throw new Error(
        'Invalid or expired setup code.',
      )
    }
  }

  if (typeof username !== 'string') {
    throw new Error('Invalid username.')
  }

  username = username.trim()

  if (!/^[a-zA-Z0-9_.-]{3,32}$/.test(username)) {
    throw new Error(
      'Username must contain 3 to 32 valid characters.',
    )
  }

  validatePassword(password)

  const stored = await createHash(password)

  const result = production
    ? (
        await env.DB.batch([
          env.DB.prepare(
            `INSERT OR IGNORE INTO users
             (id,username,password_hash)
             SELECT 1,?,?
             FROM owner_setup
             WHERE id=1
             AND setup_code=?
             AND expires_at>?`,
          ).bind(
            username,
            stored,
            activationCode,
            Date.now(),
          ),

          env.DB.prepare(
            `DELETE FROM owner_setup
             WHERE id=1
             AND EXISTS (
               SELECT 1 FROM users WHERE id=1
             )`,
          ),
        ])
      )[0]
    : await env.DB.prepare(
        `INSERT OR IGNORE INTO users
         (id,username,password_hash)
         VALUES(1,?,?)`,
      )
        .bind(username, stored)
        .run()

  if (result.meta.changes !== 1) {
    throw new Error(
      'Setup expired or owner already registered.',
    )
  }

  return createSession(
    request,
    env,
    ip,
    now,
    stored,
  )
}



// Existing owner login.

export async function login(
  request: Request,
  env: Env,
  username: string,
  password: string,
) {
  const { ip, now } =
    await checkRateLimit(request, env)

  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    username.length > MAX_LENGTH ||
    password.length > MAX_LENGTH
  ) {
    throw new Error(
      'Invalid login credentials.',
    )
  }

  let owner = await env.DB.prepare(
    'SELECT username,password_hash FROM users WHERE id=1',
  ).first<{
    username: string
    password_hash: string
  }>()

  // Compatibility with previous owner setup.

  if (
    !owner &&
    env.OWNER_USER &&
    env.OWNER_PASSWORD &&
    env.OWNER_PASSWORD.length >= MIN_PASSWORD_LENGTH &&
    safeEqual(env.OWNER_USER, username) &&
    safeEqual(env.OWNER_PASSWORD, password)
  ) {
    const stored = await createHash(password)

    await env.DB.prepare(
      `INSERT OR IGNORE INTO users
      (id,username,password_hash)
      VALUES(1,?,?)`,
    )
      .bind(username, stored)
      .run()

    owner = await env.DB.prepare(
      'SELECT username,password_hash FROM users WHERE id=1',
    ).first<{
      username: string
      password_hash: string
    }>()
  }

  const stored =
    owner?.password_hash ??
    '0'.repeat(64) + ':' + '0'.repeat(64)

  if (
    !(await verifyHash(password, stored)) ||
    !owner ||
    !safeEqual(owner.username, username)
  ) {
    throw new Error(
      'Username or password is incorrect.',
    )
  }

  return createSession(
    request,
    env,
    ip,
    now,
    owner.password_hash,
  )
}

// Validate current owner session.

export async function session(
  request: Request,
  env: Env,
) {
  const token = getToken(request)

  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    return null
  }

  return env.DB.prepare(
    `SELECT username FROM users
    JOIN sessions ON users.id=sessions.user_id
    WHERE token_hash=? AND expires_at>?`,
  )
    .bind(await sha(token), Date.now())
    .first<{
      username: string
    }>()
}

// Check whether recovery key is configured.

export async function recoveryConfigured(
  env: Env,
) {
  const row = await env.DB.prepare(
    'SELECT id FROM owner_recovery WHERE id=1',
  ).first()

  return Boolean(row)
}

// Register manually selected recovery key.
// Requires owner login and current password.

export async function setRecoveryKey(
  request: Request,
  env: Env,
  currentPassword: string,
  recoveryKey: string,
) {
  const activeSession = await session(
    request,
    env,
  )

  if (!activeSession) {
    throw new Error(
      'Please sign in first.',
    )
  }

  const { ip } = await checkRateLimit(
    request,
    env,
    'recovery-setup',
  )

  validatePassword(currentPassword)
  validateRecoveryKey(recoveryKey)

  if (currentPassword === recoveryKey) {
    throw new Error(
      'Recovery key must be different from your password.',
    )
  }

  if (await recoveryConfigured(env)) {
    throw new Error(
      'Recovery key is already configured.',
    )
  }

  const owner = await env.DB.prepare(
    'SELECT password_hash FROM users WHERE id=1',
  ).first<{
    password_hash: string
  }>()

  if (
    !owner ||
    !(await verifyHash(
      currentPassword,
      owner.password_hash,
    ))
  ) {
    throw new Error(
      'Incorrect current password.',
    )
  }

  const stored = await createHash(recoveryKey)
  const token = getToken(request)

  if (!token) {
    throw new Error(
      'Session expired. Please sign in again.',
    )
  }

  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO owner_recovery
    (id,recovery_hash,updated_at)
    SELECT 1,?,CURRENT_TIMESTAMP
    FROM users
    WHERE id=1 AND password_hash=?
    AND EXISTS (
      SELECT 1 FROM sessions
      WHERE user_id=1
      AND token_hash=?
      AND expires_at>?
    )`,
  )
    .bind(
      stored,
      owner.password_hash,
      await sha(token),
      Date.now(),
    )
    .run()

  if (result.meta.changes !== 1) {
    throw new Error(
      'Recovery setup could not be completed.',
    )
  }

  await env.DB.prepare(
    'DELETE FROM login_limits WHERE key=?',
  )
    .bind(ip)
    .run()

  return {
    success: true,
    message: 'Recovery key configured successfully.',
  }
}

// Reset owner password using recovery key.
// Does not modify business or accounting records.

export async function resetPassword(
  request: Request,
  env: Env,
  username: string,
  recoveryKey: string,
  newPassword: string,
) {
  const { ip } = await checkRateLimit(
    request,
    env,
    'password-recovery',
  )

  validatePassword(newPassword)
  validateRecoveryKey(recoveryKey)

  if (
    typeof username !== 'string' ||
    username.length > MAX_LENGTH
  ) {
    throw new Error(
      'Invalid recovery details.',
    )
  }

  if (newPassword === recoveryKey) {
    throw new Error(
      'New password must be different from your recovery key.',
    )
  }

  const owner = await env.DB.prepare(
    `SELECT
      users.username,
      users.password_hash,
      owner_recovery.recovery_hash
    FROM users
    JOIN owner_recovery
      ON owner_recovery.id=users.id
    WHERE users.id=1`,
  ).first<{
    username: string
    password_hash: string
    recovery_hash: string
  }>()

  const stored =
    owner?.recovery_hash ??
    '0'.repeat(64) + ':' + '0'.repeat(64)

  const validKey = await verifyHash(
    recoveryKey,
    stored,
  )

  if (
    !owner ||
    !validKey ||
    !safeEqual(owner.username, username)
  ) {
    throw new Error(
      'Username or recovery key is incorrect.',
    )
  }

  const newHash = await createHash(
    newPassword,
  )

  // Update password and revoke old sessions.
  // All ERP business tables remain untouched.

  const results = await env.DB.batch([
    env.DB.prepare(
      `UPDATE users
      SET password_hash=?
      WHERE id=1
      AND password_hash=?
      AND EXISTS (
        SELECT 1 FROM owner_recovery
        WHERE id=1 AND recovery_hash=?
      )`,
    ).bind(
      newHash,
      owner.password_hash,
      owner.recovery_hash,
    ),

    env.DB.prepare(
      `DELETE FROM sessions
      WHERE user_id=1
      AND EXISTS (
        SELECT 1 FROM users
        WHERE id=1 AND password_hash=?
      )`,
    ).bind(newHash),

    env.DB.prepare(
      `DELETE FROM login_limits
      WHERE key=?
      AND EXISTS (
        SELECT 1 FROM users
        WHERE id=1 AND password_hash=?
      )`,
    ).bind(ip, newHash),
  ])

  if (results[0].meta.changes !== 1) {
    throw new Error(
      'Password reset could not be completed. Try again.',
    )
  }

  return cookie(
    request,
    env,
    '',
    0,
  )
}

// Secure owner logout.

export async function logout(
  request: Request,
  env: Env,
) {
  const token = getToken(request)

  if (token) {
    await env.DB.prepare(
      'DELETE FROM sessions WHERE token_hash=?',
    )
      .bind(await sha(token))
      .run()
  }

  return cookie(request, env, '', 0)
}
