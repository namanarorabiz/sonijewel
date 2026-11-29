
export interface Env {
  DB: D1Database
  ASSETS: Fetcher
  DEMO: string
  OWNER_USER?: string
  OWNER_PASSWORD?: string
  OWNER_SETUP_KEY?: string
  LOCAL_DEO?: string
  LOCAL_DEMO?: string
}

const utf8 = new TextEncoder()

const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')

export const sha = async (input: string) =>
  hex(await crypto.subtle.digest('SHA-256', utf8.encode(input)))

const random = () =>
  hex(crypto.getRandomValues(new Uint8Array(32)))

async function hashPassword(password: string, salt: string) {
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

  for (let i = 0; i < a.length; i++)
    difference |= a.charCodeAt(i) ^ (b.charCodeAt(i) || 0)

  return difference === 0
}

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

async function checkRateLimit(
  request: Request,
  env: Env,
) {
  const ip = await sha(
    request.headers.get('CF-Connecting-IP') || 'local',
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

  if ((limit ?? 0) > 8) {
    throw new Error(
      'Too many attempts. Try again in 15 minutes.',
    )
  }

  return { ip, now }
}

async function createSession(
  request: Request,
  env: Env,
  ip: string,
  now: number,
) {
  const token = random()

  await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM login_limits WHERE key=? OR expires_at<=?',
    ).bind(ip, now),

    env.DB.prepare(
      'DELETE FROM sessions WHERE expires_at<=?',
    ).bind(now),

    env.DB.prepare(
      'INSERT INTO sessions VALUES(?,1,?)',
    ).bind(
      await sha(token),
      now + 28800000,
    ),
  ])

  return cookie(request, env, token, 28800)
}

// Check whether the initial owner account exists.

export async function setupRequired(env: Env) {
  const owner = await env.DB.prepare(
    'SELECT id FROM users WHERE id=1',
  ).first()

  return !owner
}

// Create the owner account directly from the ERP.

export async function setupOwner(
  request: Request,
  env: Env,
  username: string,
  password: string,
  setupKey: string,
) {
  const { ip, now } = await checkRateLimit(request, env)

  if (!(await setupRequired(env))) {
    throw new Error(
      'Owner account already exists. Please sign in.',
    )
  }

  if (
    !env.OWNER_SETUP_KEY ||
    env.OWNER_SETUP_KEY.length < 24
  ) {
    throw new Error(
      'Account setup has not been configured.',
    )
  }

  if (
    typeof setupKey !== 'string' ||
    setupKey.length > 256 ||
    !safeEqual(
      await sha(setupKey),
      await sha(env.OWNER_SETUP_KEY),
    )
  ) {
    throw new Error('Invalid setup key.')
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

  if (
    typeof password !== 'string' ||
    password.length < 8 ||
    password.length > 128
  ) {
    throw new Error(
      'Password must contain 8 to 128 characters.',
    )
  }

  const salt = random()
  const hash = await hashPassword(password, salt)

  const result = await env.DB.prepare(
    `INSERT OR IGNORE INTO users
    (id,username,password_hash)
    VALUES(1,?,?)`,
  )
    .bind(username, salt + ':' + hash)
    .run()

  if (result.meta.changes !== 1) {
    throw new Error(
      'Owner account already exists. Please sign in.',
    )
  }

  return createSession(request, env, ip, now)
}

// Existing account login.

export async function login(
  request: Request,
  env: Env,
  username: string,
  password: string,
) {
  const { ip, now } = await checkRateLimit(request, env)

  if (
    typeof username !== 'string' ||
    typeof password !== 'string' ||
    username.length > 128 ||
    password.length > 128
  ) {
    throw new Error('Invalid login credentials.')
  }

  let owner = await env.DB.prepare(
    'SELECT username,password_hash FROM users WHERE id=1',
  ).first<{
    username: string
    password_hash: string
  }>()

  // Preserve compatibility with existing secret-based setup.

  if (
    !owner &&
    env.OWNER_USER &&
    env.OWNER_PASSWORD &&
    env.OWNER_PASSWORD.length >= 8 &&
    safeEqual(env.OWNER_USER, username) &&
    safeEqual(env.OWNER_PASSWORD, password)
  ) {
    const salt = random()
    const hash = await hashPassword(password, salt)

    await env.DB.prepare(
      `INSERT OR IGNORE INTO users
      (id,username,password_hash)
      VALUES(1,?,?)`,
    )
      .bind(username, salt + ':' + hash)
      .run()

    owner = await env.DB.prepare(
      'SELECT username,password_hash FROM users WHERE id=1',
    ).first<typeof owner>()
  }

  const [salt, expected] = (
    owner?.password_hash ??
    '0'.repeat(64) + ':' + '0'.repeat(64)
  ).split(':')

  if (
    !safeEqual(
      await hashPassword(password, salt),
      expected,
    ) ||
    !owner ||
    !safeEqual(owner.username, username)
  ) {
    throw new Error(
      'Username or password is incorrect.',
    )
  }

  return createSession(request, env, ip, now)
}

// Validate the current login session.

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
    .first<{ username: string }>()
}

// Secure logout.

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
