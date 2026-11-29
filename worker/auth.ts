
export interface Env {
  DB: D1Database
  FILES: R2Bucket
  ASSETS: Fetcher
  DEMO: string
  OWNER_USER?: string
  OWNER_PASSWORD?: string
  LOCAL_DEMO?: string
}
const utf8 = new TextEncoder()
const hex = (bytes: ArrayBuffer | Uint8Array) =>
  Array.from(new Uint8Array(bytes), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('')
export const sha = async (input: string) =>
  hex(await crypto.subtle.digest('SHA-256', utf8.encode(input)))
const random = () => hex(crypto.getRandomValues(new Uint8Array(32)))
async function hashPassword(password: string, salt: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    utf8.encode(password),
    'PBKDF2',
    false,
    ['deriveBits'],
  )
  // Cloudflare Web Crypto caps a single PBKDF2 invocation at 100,000 iterations.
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
    const next = await crypto.subtle.importKey('raw', hash, 'PBKDF2', false, [
      'deriveBits',
    ])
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
const cookie = (request: Request, env: Env, value: string, max: number) => {
  const secure =
    new URL(request.url).protocol === 'https:' || env.LOCAL_DEMO !== 'true'
  return (
    'soni_session=' +
    value +
    '; HttpOnly; SameSite=Strict; Path=/; Max-Age=' +
    max +
    (secure ? '; Secure' : '')
  )
}
export async function login(
  request: Request,
  env: Env,
  username: string,
  password: string,
) {
  const ip = await sha(request.headers.get('CF-Connecting-IP') || 'local')
  const now = Date.now()
  const limit = await env.DB.prepare(
    `INSERT INTO login_limits VALUES(?,1,?) ON CONFLICT(key) DO UPDATE SET
    attempts=CASE WHEN expires_at<=? THEN 1 ELSE attempts+1 END,
    expires_at=CASE WHEN expires_at<=? THEN excluded.expires_at ELSE expires_at END RETURNING attempts`,
  )
    .bind(ip, now + 900000, now, now)
    .first<number>('attempts')
  if ((limit ?? 0) > 8)
    throw new Error('Too many sign-in attempts. Try again in 15 minutes.')
  let owner = await env.DB.prepare(
    'SELECT username,password_hash FROM users WHERE id=1',
  ).first<{ username: string; password_hash: string }>()
  if (
    !owner &&
    env.OWNER_USER &&
    env.OWNER_PASSWORD &&
    env.OWNER_PASSWORD.length >= 12 &&
    safeEqual(env.OWNER_USER, username) &&
    safeEqual(env.OWNER_PASSWORD, password)
  ) {
    const salt = random()
    const hash = await hashPassword(password, salt)
    await env.DB.prepare(
      'INSERT OR IGNORE INTO users(id,username,password_hash) VALUES(1,?,?)',
    )
      .bind(username, salt + ':' + hash)
      .run()
    owner = await env.DB.prepare(
      'SELECT username,password_hash FROM users WHERE id=1',
    ).first<typeof owner>()
  }
  const [salt, expected] = (
    owner?.password_hash ?? '0'.repeat(64) + ':' + '0'.repeat(64)
  ).split(':')
  if (
    !safeEqual(await hashPassword(password, salt), expected) ||
    !owner ||
    !safeEqual(owner.username, username)
  )
    throw new Error('Username or password is incorrect.')
  const token = random()
  await env.DB.batch([
    env.DB.prepare(
      'DELETE FROM login_limits WHERE key=? OR expires_at<=?',
    ).bind(ip, now),
    env.DB.prepare('DELETE FROM sessions WHERE expires_at<=?').bind(now),
    env.DB.prepare('INSERT INTO sessions VALUES(?,1,?)').bind(
      await sha(token),
      now + 28800000,
    ),
  ])
  return cookie(request, env, token, 28800)
}
export async function session(request: Request, env: Env) {
  const token = getToken(request)
  if (!token || !/^[a-f0-9]{64}$/.test(token)) return null
  return env.DB.prepare(
    'SELECT username FROM users JOIN sessions ON users.id=sessions.user_id WHERE token_hash=? AND expires_at>?',
  )
    .bind(await sha(token), Date.now())
    .first<{ username: string }>()
}
export async function logout(request: Request, env: Env) {
  const token = getToken(request)
  if (token)
    await env.DB.prepare('DELETE FROM sessions WHERE token_hash=?')
      .bind(await sha(token))
      .run()
  return cookie(request, env, '', 0)
}
