import { beforeEach, describe, expect, it } from 'vitest'
import type { DatabaseSync, SQLInputValue } from 'node:sqlite'
import { adapter, makeDatabase } from '../scripts/sqlite'
import { DAY, post, reverse, type Entry } from '../worker/engine'
import { overview, partyLedger } from '../worker/data'
import { seed } from '../worker/demo'
import { initializeDemo, makeBackup, restore } from '../worker/backup'
import type { Env } from '../worker/auth'

const date = '2026-06-29',
  customer = 'customer',
  supplier = 'supplier',
  karigar = 'karigar'
let db: DatabaseSync, workerDb: D1Database
const entry = (
  type: Entry['type'],
  fields: Entry['fields'],
  party?: string,
) => ({ id: crypto.randomUUID(), type, fields, party, date })
const tx = (type: Entry['type'], fields: Entry['fields'], party?: string) =>
  post(workerDb, entry(type, fields, party))
const value = (sql: string, ...values: SQLInputValue[]) =>
  Object.values(db.prepare(sql).get(...values) ?? {})[0]
const journal = (account: string) =>
  value(
    'SELECT COALESCE(SUM(amount),0) FROM journal_lines WHERE account=?',
    account,
  )
const pur = (fields: Entry['fields'] = {}) =>
  tx(
    'purchase',
    {
      mode: 'raw',
      metal: 'Gold',
      purity: '999',
      gross: '100',
      rate: '7000',
      paid: '50000',
      ...fields,
    },
    supplier,
  )
const ring = () =>
  tx('stock', {
    name: 'Lotus ring',
    category: 'Rings',
    metal: 'Gold',
    purity: '916',
    gross: '10',
    cost: '50000',
    price: '70000',
  })
function reconciled() {
  expect(
    value(
      'SELECT COUNT(*) FROM (SELECT transaction_id FROM journal_lines GROUP BY transaction_id HAVING SUM(amount)<>0)',
    ),
  ).toBe(0)
  expect(
    value(
      'SELECT COUNT(*) FROM (SELECT transaction_id,metal FROM metal_lines GROUP BY transaction_id,metal HAVING SUM(fine)<>0)',
    ),
  ).toBe(0)
  expect(journal('raw')).toBe(
    value('SELECT COALESCE(SUM(cost),0) FROM raw_stock'),
  )
  expect(journal('finished')).toBe(
    value(
      "SELECT COALESCE(SUM(cost),0) FROM jewellery WHERE status IN ('Available','Reserved','Under repair')",
    ),
  )
  expect(journal('wip')).toBe(value('SELECT COALESCE(SUM(cost),0) FROM jobs'))
}

beforeEach(() => {
  db = makeDatabase()
  db.exec(
    "INSERT INTO parties(id,name,type) VALUES ('customer','Ananya','customer'),('supplier','Bullion house','supplier'),('karigar','Mohan','karigar')",
  )
  workerDb = adapter(db)
})
describe('atomic posting and reconciliation', () => {
  it('posts purchase, input tax and supplier payment and rejects duplicate invoices', async () => {
    await pur({ tax: '120.01', invoice: 'A-22' })
    await expect(pur({ invoice: 'a-22' })).rejects.toThrow('Duplicate')
    await tx('payment', { amount: '20000', method: 'bank' }, supplier)
    expect(journal('raw')).toBe(69930000)
    expect(journal('gstinput')).toBe(12001)
    expect(journal('ap')).toBe(-62942001)
    expect(journal('bank')).toBe(-2000000)
    reconciled()
  })
  it('posts an exchange, partial sale and receipt, protects stock and calculates profit at cost', async () => {
    const item = await ring()
    const exchange = await tx(
      'exchange',
      {
        gross: '5',
        metal: 'Gold',
        purity: '900',
        rate: '7000',
        discount: '500',
      },
      customer,
    )
    const sale = entry(
      'sale',
      {
        items: [item.id],
        making: '5000',
        paid: '20000',
        secondPaid: '5000',
        secondMethod: 'upi',
        exchange: exchange.id,
      },
      customer,
    )
    expect(await post(workerDb, sale)).toEqual(await post(workerDb, sale))
    await expect(tx('sale', { items: [item.id] }, customer)).rejects.toThrow(
      'unavailable',
    )
    expect(value('SELECT status FROM jewellery WHERE id=?', item.id)).toBe(
      'Sold',
    )
    expect(journal('sales')).toBe(-7500000)
    expect(journal('cogs')).toBe(5000000)
    expect(journal('cgst')).toBe(-112500)
    expect(journal('ar')).toBe(2125000)
    expect(journal('advance')).toBe(0)
    expect(journal('cash')).toBe(2000000)
    expect(journal('upi')).toBe(500000)
    await tx('receipt', { amount: '21250', method: 'bank' }, customer)
    expect(journal('ar')).toBe(0)
    const dash = await overview(workerDb, '2026-06-01', date)
    expect(dash.chart[0].profit).toBe(2500000)
    await expect(
      reverse(workerDb, sale.id, 'Reverse prior sale'),
    ).rejects.toThrow('dependent')
    reconciled()
  })
  it('prevents reuse or reversal of consumed exchange credit and restocks on reversal', async () => {
    const item = await ring(),
      item2 = await ring()
    const exchange = await tx(
      'exchange',
      { gross: '5', purity: '900', rate: '7000' },
      customer,
    )
    const sale = await tx(
      'sale',
      { items: [item.id], exchange: exchange.id },
      customer,
    )
    await expect(
      tx('sale', { items: [item2.id], exchange: exchange.id }, customer),
    ).rejects.toThrow('already used')
    await expect(
      reverse(workerDb, exchange.id, 'Remove exchange'),
    ).rejects.toThrow('dependent')
    await reverse(workerDb, sale.id, 'Correct invoice')
    expect(value('SELECT status FROM jewellery WHERE id=?', item.id)).toBe(
      'Available',
    )
    expect(journal('sales')).toBe(0)
    await reverse(workerDb, exchange.id, 'Remove exchange credit')
    expect(journal('advance')).toBe(0)
    reconciled()
  })
  it('keeps money, metal and agreed valuation separate through metal settlement', async () => {
    await pur({ metalDue: '10', settlementRate: '7000' })
    expect(journal('ap-metal')).toBe(-7000000)
    expect(
      (await partyLedger(workerDb, date, date)).find((r) => r.id === supplier)
        ?.gold,
    ).toBe(-10000)
    await tx(
      'metal-settlement',
      {
        direction: 'pay',
        metal: 'Gold',
        purity: '999',
        fine: '4',
        rate: '7100',
      },
      supplier,
    )
    expect(journal('ap-metal')).toBe(-4200000)
    expect(journal('ap')).toBe(-57930000)
    expect(
      (await partyLedger(workerDb, date, date)).find((r) => r.id === supplier)
        ?.gold,
    ).toBe(-6000)
    reconciled()
  })
  it('moves raw stock to WIP, receives finished stock, approves wastage and leaves discrepancies outstanding', async () => {
    await pur()
    const job = await tx(
      'job-issue',
      {
        name: 'Filigree commission',
        lot: 'Gold-999-raw',
        gross: '20',
        expected: date,
      },
      karigar,
    )
    await expect(
      tx(
        'job-receive',
        { job: job.id, returned: '2', waste: '0.400' },
        karigar,
      ),
    ).rejects.toThrow('reason')
    const receipt = await tx(
      'job-receive',
      {
        job: job.id,
        name: 'Gold necklace',
        category: 'Necklaces',
        gross: '14',
        purity: '916',
        returned: '2',
        waste: '0.400',
        labour: '1600',
        paid: '500',
        notes: 'Approved filing loss',
      },
      karigar,
    )
    expect(value('SELECT fine FROM jobs WHERE id=?', job.id)).toBe(4756)
    expect(journal('adjust')).toBe(280000)
    expect(journal('ap')).toBe(-65040000)
    expect(value('SELECT fine FROM jewellery WHERE id=?', receipt.id)).toBe(
      12824,
    )
    await reverse(workerDb, receipt.id, 'Correct finished weight')
    expect(value('SELECT fine FROM jobs WHERE id=?', job.id)).toBe(19980)
    reconciled()
  })
  it('holds a customer advance until a ready order becomes a sale', async () => {
    const item = await ring()
    const order = await tx(
      'order',
      {
        name: 'Custom ring',
        gross: '10',
        rate: '7700',
        paid: '12000',
        expected: date,
      },
      customer,
    )
    expect(journal('sales')).toBe(0)
    expect(journal('advance')).toBe(-1200000)
    for (const status of [
      'Design approved',
      'In manufacturing',
      'Ready for delivery',
    ])
      await tx('order-status', { order: order.id, status }, customer)
    await tx('sale', { items: [item.id], order: order.id }, customer)
    expect(value('SELECT status FROM orders WHERE id=?', order.id)).toBe(
      'Delivered',
    )
    expect(journal('advance')).toBe(0)
    expect(journal('ar')).toBe(6010000)
    reconciled()
  })
  it('tracks opposite obligations and different metals without netting a settlement', async () => {
    const item = await ring()
    await tx(
      'sale',
      {
        items: [item.id],
        metal: 'Gold',
        metalDue: '2',
        settlementRate: '7000',
      },
      customer,
    )
    await tx('opening', { direction: 'pay', gold: '2', silver: '3' }, customer)
    await tx(
      'metal-settlement',
      {
        direction: 'receive',
        metal: 'Gold',
        purity: '999',
        fine: '1',
        rate: '7300',
      },
      customer,
    )
    const party = (await partyLedger(workerDb, date, date)).find(
      (r) => r.id === customer,
    )
    expect(party?.gold_receivable).toBe(1000)
    expect(party?.gold_payable).toBe(2000)
    expect(party?.silver_payable).toBe(3000)
    expect(journal('ar-metal')).toBe(700000)
    expect(journal('raw')).toBe(730000)
    reconciled()
  })
  it('holds pledged metal, applies it to a sale and restores it on reversal', async () => {
    const item = await ring()
    const order = await tx(
      'order',
      {
        name: 'Custom ring',
        gross: '10',
        rate: '7700',
        paid: '12000',
        metalAdvance: '1.250',
        advancePurity: '999',
        advanceRate: '6000',
        expected: date,
      },
      customer,
    )
    expect(journal('sales')).toBe(0)
    expect(journal('advance-metal')).toBe(-750000)
    expect(
      value("SELECT fine FROM raw_stock WHERE grade='order-advance'"),
    ).toBe(1250)
    for (const status of [
      'Design approved',
      'In manufacturing',
      'Ready for delivery',
    ])
      await tx('order-status', { order: order.id, status }, customer)
    const sale = await tx(
      'sale',
      { items: [item.id], order: order.id },
      customer,
    )
    expect(journal('advance-metal')).toBe(0)
    expect(journal('ar')).toBe(5260000)
    expect(value("SELECT fine FROM raw_stock WHERE grade='raw'")).toBe(1250)
    await reverse(workerDb, sale.id, 'Restore pledged metal credit')
    expect(journal('advance-metal')).toBe(-750000)
    expect(value('SELECT advance_fine FROM orders WHERE id=?', order.id)).toBe(
      1250,
    )
    await tx('order-status', { order: order.id, status: 'Cancelled' }, customer)
    expect(journal('advance-metal')).toBe(0)
    expect(journal('advance')).toBe(0)
    expect(journal('raw')).toBe(0)
    reconciled()
  })
  it('allocates full cost across a multi-piece purchase and moves a melted piece to scrap', async () => {
    await tx(
      'purchase',
      {
        quantity: '3',
        mode: 'finished',
        name: 'Lotus bangle',
        sku: 'BG-03',
        metal: 'Gold',
        purity: '916',
        gross: '10',
        rate: '7110.05',
        making: '0.01',
      },
      supplier,
    )
    expect(value('SELECT COUNT(*) FROM jewellery')).toBe(3)
    expect(value('SELECT SUM(cost) FROM jewellery')).toBe(journal('finished'))
    const item = value("SELECT id FROM jewellery WHERE sku='BG-03'")
    const cost = value('SELECT cost FROM jewellery WHERE id=?', item)
    await tx('adjustment', {
      mode: 'melt',
      item: String(item),
      notes: 'Approved remanufacturing',
    })
    expect(value('SELECT status FROM jewellery WHERE id=?', item)).toBe(
      'Melted',
    )
    expect(journal('raw')).toBe(cost)
    reconciled()
  })
  it('initializes an empty demo atomically and shifts persisted dates together', async () => {
    const files = new Map<
      string,
      { body: string; customMetadata: Record<string, string> }
    >()
    const env = {
      DEMO: 'true',
      DB: workerDb,
      FILES: {
        put: async (
          key: string,
          body: string,
          options: { customMetadata: Record<string, string> },
        ) => {
          files.set(key, { body, customMetadata: options.customMetadata })
        },
        get: async (key: string) => {
          const file = files.get(key)
          return file
            ? {
                text: async () => file.body,
                customMetadata: file.customMetadata,
              }
            : null
        },
      },
    } as unknown as Env
    await initializeDemo(env)
    expect(value('SELECT MAX(date) FROM transactions')).toBe(DAY())
    expect(
      value("SELECT COUNT(*) FROM jewellery WHERE status='Available'"),
    ).toBe(40)
    const expected = value(
      "SELECT json_extract(data,'$.expected') FROM transactions WHERE id=(SELECT id FROM orders LIMIT 1)",
    )
    expect(expected).toBe(value('SELECT expected FROM orders LIMIT 1'))
    await tx('income', { amount: '12.30', method: 'bank' })
    await restore(env, 'demo')
    expect(value('SELECT COUNT(*) FROM transactions WHERE amount=1230')).toBe(0)
    reconciled()
  })
  it('preserves a concurrent edit that arrives during a pre-restore backup', async () => {
    const files = new Map<
      string,
      { body: string; customMetadata: Record<string, string> }
    >()
    let race = false
    const env = {
      DEMO: 'false',
      DB: workerDb,
      FILES: {
        put: async (
          key: string,
          body: string,
          options: { customMetadata: Record<string, string> },
        ) => {
          files.set(key, { body, customMetadata: options.customMetadata })
          if (race)
            await tx('income', {
              amount: '12.30',
              name: 'Concurrent edit',
              method: 'bank',
            })
        },
        get: async (key: string) => {
          const file = files.get(key)
          return file
            ? {
                text: async () => file.body,
                customMetadata: file.customMetadata,
              }
            : null
        },
        delete: async (key: string) => files.delete(key),
      },
    } as unknown as Env
    const backup = await makeBackup(env)
    race = true
    await expect(restore(env, backup.id)).rejects.toThrow(
      'Business records changed',
    )
    expect(journal('bank')).toBe(1230)
    expect(files.size).toBe(1)
  })
  it('seeds a coherent demo and rejects reset in production before touching storage', async () => {
    await expect(restore({ DEMO: 'false' } as Env, 'demo')).rejects.toThrow(
      'unavailable',
    )
    await seed(workerDb)
    expect(value('SELECT COUNT(*) FROM transactions')).toBeGreaterThan(100)
    expect(
      value("SELECT COUNT(*) FROM jewellery WHERE status='Available'"),
    ).toBe(40)
    expect(value('SELECT COUNT(*) FROM jobs')).toBe(10)
    expect(value('SELECT COUNT(*) FROM orders')).toBe(15)
    reconciled()
  })
})
