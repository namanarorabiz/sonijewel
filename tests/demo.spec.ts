
import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from '@playwright/test'
import type { Snapshot, Transaction } from '../src/data'

const password = () => {
  if (!process.env.OWNER_PASSWORD)
    throw new Error('Run npm run setup:demo first')
  return process.env.OWNER_PASSWORD
}
const base = process.env.SONI_TEST_URL ?? 'http://127.0.0.1:3000'
async function login(page: Page) {
  await page.goto('/')
  await page.getByLabel('Username').fill(process.env.OWNER_USER || 'owner')
  await page.getByLabel('Password', { exact: true }).fill(password())
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Business performance' }),
  ).toBeVisible({ timeout: 80000 })
}
const snapshot = async (request: APIRequestContext): Promise<Snapshot> => {
  const response = await request.get('/api/snapshot?from=2020-01-01')
  expect(response.ok(), await response.text()).toBeTruthy()
  return response.json()
}
const post = (request: APIRequestContext, path: string, data: unknown) =>
  request.post('/api/' + path, {
    data,
    headers: { Origin: new URL(base).origin },
  })
const amount = (state: Snapshot, account: string) =>
  Number(
    state.dash.balances.find((row) => row.account === account)?.amount ?? 0,
  )
const fine = (state: Snapshot, metal: string) =>
  [...state.dash.raw, ...state.dash.inventory, ...state.dash.wip]
    .filter((row) => row.metal === metal)
    .reduce((total, row) => total + Number(row.fine), 0)

test.beforeEach(async ({ request }) => {
  expect(await (await request.get('/api/environment')).json()).toEqual({
    demo: true,
    local: true,
  })
})

test('owner access and protected demo reset', async ({ page, request }) => {
  expect((await request.get('/api/snapshot')).status()).toBe(401)
  expect(
    (await post(request, 'demo-reset', { confirm: 'RESET DEMO' })).status(),
  ).toBe(401)
  const rejected = await request.post('/api/login', {
    data: { username: 'owner', password: 'invalid' },
    headers: { Origin: 'https://wrong.example' },
  })
  expect(rejected.status()).toBe(403)
  await login(page)
  await expect(
    page.getByText('Demo Environment', { exact: true }),
  ).toBeVisible()
  const invalid = await post(page.request, 'demo-reset', { confirm: 'yes' })
  expect(invalid.status()).toBe(400)
  await page.getByRole('button', { name: 'Owner profile' }).click()
  await page.getByRole('button', { name: 'Logout', exact: true }).last().click()
  await expect(
    page.getByRole('button', { name: 'Sign in', exact: true }),
  ).toBeVisible()
  expect((await page.request.get('/api/session')).status()).toBe(401)
})

test('sells jewellery with a separate exchange, partial payment and reconciled journals', async ({
  page,
}) => {
  await login(page)
  const reset = await post(page.request, 'demo-reset', {
    confirm: 'RESET DEMO',
  })
  expect(reset.ok(), await reset.text()).toBeTruthy()
  const initial = await snapshot(page.request)
  const jewellery = initial.items.find(
    (item) =>
      item.status === 'Available' &&
      item.metal === 'Gold' &&
      Number(item.price) > 3500000,
  )!
  const customer = initial.parties.find((p) => p.type === 'customer')!
  const exchangeId = crypto.randomUUID()
  const exchange = await post(page.request, 'transactions', {
    id: exchangeId,
    type: 'exchange',
    date: initial.dash.today,
    party: customer.id,
    fields: {
      name: 'Playwright gold exchange',
      metal: 'Gold',
      gross: '2.000',
      purity: '900',
      rate: '7500',
      discount: '100',
    },
  })
  expect(exchange.ok(), await exchange.text()).toBeTruthy()
  await page.reload()
  await expect(
    page.getByRole('heading', { name: 'Business performance' }),
  ).toBeVisible()
  await page.locator('.hero').getByRole('button', { name: 'New sale' }).click()
  const form = page.getByRole('dialog')
  await form
    .getByLabel('Customer', { exact: true })
    .selectOption(String(customer.id))
  await form.getByLabel('Search jewellery stock').fill(String(jewellery.sku))
  await form
    .getByRole('button', { name: new RegExp(String(jewellery.sku)) })
    .click()
  await form.getByLabel('Making charge / percentage').fill('1150.25')
  await form.getByLabel('Exchange credit').selectOption(exchangeId)
  await form.getByLabel('Amount paid / received (₹)').fill('4500.75')
  await form.getByRole('button', { name: 'Post sale & open invoice' }).click()
  await expect(
    page.getByRole('heading', { name: 'GST Tax Invoice' }),
  ).toBeVisible()
  await expect(
    page.getByText('Exchange adjustment', { exact: true }),
  ).toBeVisible()
  const final = await snapshot(page.request)
  const delta = Number(jewellery.price) + 115025
  const tax = Math.round(delta * 0.03)
  const invoice = final.history.find(
    (row) =>
      row.type === 'sale' &&
      row.party_id === customer.id &&
      row.amount === delta + tax,
  )!
  expect(invoice).toBeTruthy()
  expect(final.items.find((r) => r.id === jewellery.id)?.status).toBe('Sold')
  expect(amount(final, 'cash') - amount(initial, 'cash')).toBe(450075)
  expect(amount(final, 'ar') - amount(initial, 'ar')).toBe(
    delta + tax - 450075 - 1340000,
  )
  expect(amount(final, 'advance')).toBe(amount(initial, 'advance'))
  expect(amount(final, 'raw') - amount(initial, 'raw')).toBe(1340000)
  expect(amount(final, 'finished') - amount(initial, 'finished')).toBe(
    -Number(jewellery.cost),
  )
  expect(amount(final, 'cogs') - amount(initial, 'cogs')).toBe(
    Number(jewellery.cost),
  )
  expect(amount(final, 'sales') - amount(initial, 'sales')).toBe(-delta)
  expect(fine(final, 'Gold') - fine(initial, 'Gold')).toBe(
    1800 - Number(jewellery.fine),
  )
  const detail = await page.request.get('/api/transactions/' + invoice.id)
  const record: Transaction = await detail.json()
  const journal = record.data.journal as { amount: number }[]
  const metal = record.data.metals as { fine: number }[]
  expect(journal.reduce((sum, row) => sum + row.amount, 0)).toBe(0)
  expect(metal.reduce((sum, row) => sum + row.fine, 0)).toBe(0)
  expect(record.data.taxable).toBe(delta)
  const duplicate = await post(page.request, 'transactions', {
    id: crypto.randomUUID(),
    type: 'sale',
    party: customer.id,
    fields: { items: [jewellery.id] },
  })
  expect(duplicate.ok()).toBeFalsy()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Business performance' }),
  ).toBeVisible()
  expect(
    (await post(page.request, 'demo-reset', { confirm: 'RESET DEMO' })).ok(),
  ).toBeTruthy()
  const restored = await snapshot(page.request)
  expect(restored.history.length).toBe(initial.history.length)
  expect(fine(restored, 'Gold')).toBe(fine(initial, 'Gold'))
})

test('uses mobile navigation and stock filters without page overflow', async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await login(page)
  const nav = page.getByRole('navigation', { name: 'Mobile navigation' })
  await expect(nav).toBeVisible()
  await nav.getByRole('button', { name: 'Stock', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'All jewellery' }),
  ).toBeVisible()
  await page.getByLabel('Search records').fill('GL-001')
  await expect(page.getByRole('button', { name: /GL-001/ })).toHaveCount(1)
  expect(
    await page.evaluate(() => document.documentElement.scrollWidth),
  ).toBeLessThanOrEqual(390)
  await nav.getByRole('button', { name: 'New Entry', exact: true }).click()
  await expect(
    page.getByRole('dialog').getByRole('button', { name: 'Old gold exchange' }),
  ).toBeVisible()
  await page.getByRole('button', { name: 'Close', exact: true }).click()
  await nav.getByRole('button', { name: 'Ledger', exact: true }).click()
  await expect(
    page.getByRole('heading', { name: 'Party ledger' }),
  ).toBeVisible()
})

test('persists editable drafts and verifies backup restore on D1 and R2', async ({
  page,
}) => {
  await login(page)
  const state = await snapshot(page.request)
  const id = crypto.randomUUID()
  const draft = {
    id,
    type: 'income',
    date: state.dash.today,
    fields: { name: 'Adjustment draft', amount: '45.25', method: 'bank' },
  }
  expect((await post(page.request, 'drafts', draft)).ok()).toBeTruthy()
  const backup = await post(page.request, 'backups', {})
  expect(backup.ok(), await backup.text()).toBeTruthy()
  const saved = await backup.json()
  const download = await page.request.get('/api/backups/' + saved.id)
  expect(download.ok()).toBeTruthy()
  expect((await download.json()).schema).toBe(3)
  expect((await post(page.request, 'transactions', draft)).ok()).toBeTruthy()
  expect((await page.request.get('/api/drafts/' + id)).status()).toBe(404)
  expect(amount(await snapshot(page.request), 'bank')).toBe(
    amount(state, 'bank') + 4525,
  )
  const restored = await post(page.request, 'restore', {
    id: saved.id,
    confirm: 'RESTORE',
  })
  expect(restored.ok(), await restored.text()).toBeTruthy()
  expect((await page.request.get('/api/drafts/' + id)).ok()).toBeTruthy()
  expect(amount(await snapshot(page.request), 'bank')).toBe(
    amount(state, 'bank'),
  )
  expect((await post(page.request, 'drafts/delete', { id })).ok()).toBeTruthy()
})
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
