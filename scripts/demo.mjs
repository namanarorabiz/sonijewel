
import { randomBytes } from 'node:crypto'
import { writeFile } from 'node:fs/promises'
const password =
  process.env.SONI_DEMO_PASSWORD || randomBytes(12).toString('base64url')
if (password.length < 12 || /[\r\n]/.test(password))
  throw new Error(
    'Use a demo password of at least 12 characters without line breaks',
  )
try {
  await writeFile(
    '.dev.vars',
    `OWNER_USER=owner\nOWNER_PASSWORD=${JSON.stringify(password)}\nLOCAL_DEMO=true\n`,
    { flag: 'wx', mode: 0o600 },
  )
  console.log('Local demo user: owner\nPassword: ' + password)
} catch (error) {
  if (error.code !== 'EEXIST') throw error
  console.log('Using existing .dev.vars')
}
