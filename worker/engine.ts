import { z } from 'zod'
import { decimal, fineWeight, gst, proportion, weightedCost } from './math'
export const DAY = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
export const metalSide = `CASE
    WHEN COALESCE(original.type,t.type)='purchase' THEN 'pay'
    WHEN COALESCE(original.type,t.type)='sale' THEN 'receive'
    ELSE COALESCE(json_extract(COALESCE(original.data,t.data),'$.request.direction'),'receive')
  END`
export const METALS = ['Gold', 'Silver'] as const
export const METHODS = ['cash', 'bank', 'upi', 'card'] as const
export const CATEGORIES = [
  'Rings',
  'Earrings',
  'Necklaces',
  'Tops',
  'Chains',
  'Bangles',
  'Bracelets',
  'Pendants',
  'Anklets',
  'Coins',
  'Bars',
  'Mangalsutra',
  'Other jewellery',
]
export const STATUSES = [
  'Order received',
  'Design approved',
  'In manufacturing',
  'Ready for delivery',
  'Delivered',
  'Cancelled',
]
export const TYPES = [
  'sale',
  'purchase',
  'exchange',
  'receipt',
  'payment',
  'income',
  'expense',
  'capital',
  'drawings',
  'transfer',
  'stock',
  'adjustment',
  'metal-settlement',
  'job-issue',
  'job-receive',
  'order',
  'order-status',
  'opening',
] as const
const reference = z.string().min(1).max(120)
export const entryInput = z.object({
  id: z.string().uuid(),
  type: z.enum(TYPES),
  date: z.iso.date().optional(),
  party: reference.optional(),
  fields: z
    .record(
      z.string(),
      z.union([
        z.string().max(1500),
        z.number(),
        z.boolean(),
        z.array(z.string().max(120)).max(40),
      ]),
    )
    .default({}),
})
export type Entry = z.input<typeof entryInput>
type Item = {
  id: string
  sku: string
  name: string
  category: string
  metal: string
  purity: number
  gross: number
  stone: number
  deductions: number
  fine: number
  cost: number
  price: number
  huid: string
  status: string
  photo: string
}
type Lot = {
  id: string
  metal: string
  purity: number
  grade: string
  fine: number
  cost: number
}
type Job = {
  id: string
  party_id: string
  name: string
  metal: string
  fine: number
  cost: number
  status: string
}
type Order = {
  id: string
  party_id: string
  credit: number
  status: string
  metal: string
  advance_fine: number
  advance_value: number
  advance_purity: number
}
type Line = { account: string; amount: number; party: string | null }
type MetalLine = {
  metal: string
  account: string
  fine: number
  party: string | null
}

export const settingsDefaults = {
  name: "Soni Jewel's",
  address: '24 Johari Bazaar, Jaipur, Rajasthan',
  gstin: '',
  phone: '',
  state: '08',
  gst: '3',
  hsn: '7113',
  terms: 'Please retain this invoice for your records.',
  logo: '',
  owner: 'Owner',
  backupHour: '',
  email: '',
  bankName: '',
  bankAccount: '',
  bankIfsc: '',
  bankBranch: '',
}

export async function settings(db: D1Database) {
  const rows = (
    await db
      .prepare('SELECT key,value FROM settings')
      .all<{ key: string; value: string }>()
  ).results
  return {
    ...settingsDefaults,
    ...Object.fromEntries(rows.map((r) => [r.key, r.value])),
  }
}
export const all = async <T = Record<string, unknown>>(
  db: D1Database,
  sql: string,
  ...args: unknown[]
) =>
  (
    await db
      .prepare(sql)
      .bind(...args)
      .all<T>()
  ).results
const one = async <T>(db: D1Database, sql: string, ...args: unknown[]) =>
  db
    .prepare(sql)
    .bind(...args)
    .first<T>()
const required = <T>(value: T | null, msg: string): T => {
  if (value === null) throw new Error(msg)
  return value
}
const positive = (value: number, msg: string) => {
  if (value <= 0) throw new Error(msg)
  return value
}
const money = (v: unknown) => decimal(v, 2)
const grams = (v: unknown) => decimal(v, 3)
export function validateLedger(journal: Line[], metal: MetalLine[]) {
  const signed = (values: number[]) =>
    values.reduce((sum, value) => sum + BigInt(value), 0n)
  if (
    [...journal.map((row) => row.amount), ...metal.map((row) => row.fine)].some(
      (value) => !Number.isSafeInteger(value),
    )
  )
    throw new Error('Posting exceeds supported precision')
  if (
    signed(journal.map((row) => row.amount)) !== 0n ||
    METALS.some(
      (kind) =>
        signed(
          metal.filter((row) => row.metal === kind).map((row) => row.fine),
        ) !== 0n,
    )
  )
    throw new Error('Unbalanced journal')
}
export async function post(db: D1Database, payload: unknown) {
  const { id, type, date = DAY(), party, fields: f } = entryInput.parse(payload)
  const history = await one<{
    reference: string
    type: string
    party_id: string | null
    date: string
    data: string
  }>(
    db,
    'SELECT reference,type,party_id,date,data FROM transactions WHERE id=?',
    id,
  )
  if (history) {
    if (
      history.type !== type ||
      history.party_id !== (party ?? null) ||
      history.date !== date ||
      JSON.stringify(JSON.parse(history.data).request) !== JSON.stringify(f)
    )
      throw new Error('This posting reference was already used')
    return { id, reference: history.reference }
  }
  const text = (key: string, fallback = '') => String(f[key] ?? fallback).trim()
  const photo = text('photo')
  if (photo && !/^\/api\/photo\/[0-9a-f-]{36}$/i.test(photo))
    throw new Error('Upload a photograph for this field')
  const value = (key: string) => money(f[key])
  const weight = (key: string) => grams(f[key])
  const method = z.enum(METHODS).parse(text('method', 'cash'))
  const metal = z.enum(METALS).parse(text('metal', 'Gold'))
  const purity = z.coerce
    .number()
    .int()
    .min(1)
    .max(1000)
    .parse(text('purity', '916'))
  const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
  const writes: D1PreparedStatement[] = []
  const journal: Line[] = []
  const metals: MetalLine[] = []
  const line = (account: string, amount: number, who: string | null = null) => {
    if (amount) journal.push({ account, amount, party: who })
  }
  const pair = (debit: string, credit: string, amount: number) => {
    line(debit, amount)
    line(credit, -amount)
  }
  const ml = (
    kind: string,
    account: string,
    fine: number,
    who: string | null = null,
  ) => {
    if (fine) metals.push({ metal: kind, account, fine, party: who })
  }
  const guard = (sql: string, ...args: unknown[]) =>
    writes.push(
      q(
        'INSERT INTO guards(ok) VALUES(CASE WHEN EXISTS(' +
          sql +
          ') THEN 1 ELSE 0 END)',
        ...args,
      ),
    )
  const move = (
    item: string | null,
    lot: string | null,
    job: string | null,
    fine: number,
    cost: number,
    before: string | null = null,
    after: string | null = null,
  ) =>
    writes.push(
      q(
        'INSERT INTO inventory_movements(transaction_id,item_id,lot_id,job_id,fine,cost,before_status,after_status) VALUES(?,?,?,?,?,?,?,?)',
        id,
        item,
        lot,
        job,
        fine,
        cost,
        before,
        after,
      ),
    )
  
  const mustParty = async (kind?: string) => {
    const row = required(
      await one<{
        id: string
        type: string
        name: string
        gstin: string
        address: string
        phone: string
        email: string
      }>(
        db,
        'SELECT id,type,name,gstin,address,phone,email FROM parties WHERE id=?',
        party ?? '',
      ),
      'Select a party',
    )
    if (kind && row.type !== kind) throw new Error('Select a ' + kind)
    return row
  }

  const lotAt = async (
    kind: string,
    p: number,
    grade: string,
  ): Promise<Lot> => {
    const key = kind + '-' + p + '-' + grade
    return (
      (await one<Lot>(db, 'SELECT * FROM raw_stock WHERE id=?', key)) ?? {
        id: key,
        metal: kind,
        purity: p,
        grade,
        fine: 0,
        cost: 0,
      }
    )
  }
  const changeLot = (lot: Lot, fine: number, cost: number) => {
    writes.push(
      q(
        'INSERT OR IGNORE INTO raw_stock(id,metal,purity,grade,fine,cost) VALUES(?,?,?,?,0,0)',
        lot.id,
        lot.metal,
        lot.purity,
        lot.grade,
      ),
    )
    guard(
      'SELECT 1 FROM raw_stock WHERE id=? AND fine=? AND cost=?',
      lot.id,
      lot.fine,
      lot.cost,
    )
    writes.push(
      q(
        'UPDATE raw_stock SET fine=fine+?,cost=cost+? WHERE id=?',
        fine,
        cost,
        lot.id,
      ),
    )
    move(null, lot.id, null, fine, cost)
  }
  const applyOrderMetal = async (order: Order, refund: boolean) => {
    if (!order.advance_fine) return
    const lot = await lotAt(order.metal, order.advance_purity, 'order-advance')
    const cost = weightedCost(lot.cost, lot.fine, order.advance_fine)
    changeLot(lot, -order.advance_fine, -cost)
    if (refund) {
      line('raw', -cost)
      line('adjust', cost - order.advance_value)
      ml(order.metal, 'raw', -order.advance_fine)
      ml(order.metal, 'external', order.advance_fine)
    } else
      changeLot(
        await lotAt(order.metal, order.advance_purity, 'raw'),
        order.advance_fine,
        cost,
      )
    line('advance-metal', order.advance_value, order.party_id)
    ml(order.metal, 'order-party', order.advance_fine, order.party_id)
    ml(order.metal, 'obligation', -order.advance_fine)
  }
  const addItem = (
    key: string,
    cost: number,
    source: string | null,
    overrides: Record<string, string | number> = {},
  ) => {
    const gross = Number(overrides.gross ?? weight('gross')),
      stone = weight('stone'),
      deductions = weight('deductions')
    const itemMetal = String(overrides.metal ?? metal),
      fine = fineWeight(gross, stone, deductions, purity)
    const suffix = String(overrides.suffix ?? '')
    const sku =
      text('sku', 'SJ-' + key.replaceAll('-', '').slice(-10).toUpperCase()) +
      suffix
    const name = z
      .string()
      .min(2)
      .max(120)
      .parse(text('name', 'Jewellery item'))
    writes.push(
      q(
        'INSERT INTO jewellery(id,sku,barcode,name,category,metal,purity,gross,stone,deductions,fine,cost,price,huid,supplier_id,photo,location,notes) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        key,
        sku,
        text('barcode') ? text('barcode') + suffix : sku,
        name,
        z.string().trim().min(1).max(80).parse(text('category', 'Other jewellery')),
        itemMetal,
        purity,
        gross,
        stone,
        deductions,
        fine,
        cost,
        value('price'),
        text('huid'),
        source,
        photo,
        text('location', 'Showroom'),
        text('notes'),
      ),
    )
    move(key, null, null, fine, cost, null, 'Available')
    ml(itemMetal, 'finished', fine)
    return { fine, key, metal: itemMetal }
  }
  const updateItem = (
    item: Item,
    status: string,
    fine: number,
    cost: number,
  ) => {
    guard(
      
      `SELECT 1 FROM jewellery
       WHERE id=? AND status=?
       AND gross=? AND stone=? AND deductions=?
       AND fine=? AND cost=? AND price=?`,
      item.id,
      item.status,
      item.gross,
      item.stone,
      item.deductions,
      item.fine,
      item.cost,
      item.price,
    )

    writes.push(q('UPDATE jewellery SET status=? WHERE id=?', status, item.id))
    move(item.id, null, null, fine, cost, item.status, status)
  }
  const convert = (fine: number) => proportion(fine, value('rate'), 1000)
  let amount = 0
  let description = text('name')
  let saved: Record<string, unknown> = { request: f, notes: text('notes') }
  
  if (
    type === 'stock' ||
    type === 'purchase' ||
    type === 'exchange'
  ) {
    const supplier =
      type === 'purchase'
        ? await mustParty('supplier')
        : type === 'exchange'
          ? await mustParty('customer')
          : null

    const mode =
      type === 'exchange'
        ? 'old'
        : type === 'stock'
          ? 'finished'
          : z
              .enum([
                'finished',
                'raw',
                'old',
                'scrap',
              ])
              .parse(text('mode', 'finished'))

    const discount = value('discount')

    const quantity =
      type === 'purchase' &&
      mode === 'finished'
        ? z.coerce
            .number()
            .int()
            .min(1)
            .max(10)
            .parse(text('quantity', '1'))
        : 1

    const fine =
      fineWeight(
        weight('gross'),
        weight('stone'),
        weight('deductions'),
        purity,
      ) * quantity

    if (type === 'stock' && !text('cost')) {
      throw new Error('Enter the total acquisition cost')
    }


    const baseCost =
      type === 'stock'
        ? value('cost')
        
        : convert(
            type === 'purchase'
              ? (
                  weight('gross') -
                  weight('stone') -
                  weight('deductions')
                ) * quantity
              : fine,
          ) +

          value('making') +
          value('stoneValue') +
          value('charges') -
          discount

    if (
      baseCost < 0 ||
      (type !== 'stock' && !baseCost)
    )
      throw new Error(
        'Check rate, charges and discount',
      )

    // GST classification and purchase tax.

    const taxMode =
      type === 'purchase' && text('taxMode')
        ? z
            .enum(['gst', 'non-gst'])
            .parse(text('taxMode'))
        : 'legacy'

    const purchaseConfig =
      type === 'purchase'
        ? await settings(db)
        : null

    let tax = value('tax')
    let inputTax = tax
    let gstRateBps: number | null = null
    let taxes: ReturnType<typeof gst> | null =
      null

    let supply = ''
    let supplierState = ''
    let taxReason = ''

    if (
      type === 'purchase' &&
      purchaseConfig
    ) {
      if (taxMode === 'gst') {
        if (!text('gst'))
          throw new Error(
            'Enter the applicable GST rate',
          )

        gstRateBps = decimal(
          text('gst'),
          2,
        )

        if (gstRateBps > 10000)
          throw new Error(
            'Invalid GST rate',
          )

        supplierState = z
          .string()
          .regex(
            /^\d{2}$/,
            'Enter the supplier GST state code',
          )
          .parse(
            text(
              'supplierState',
              supplier?.gstin.slice(0, 2) ||
                '',
            ),
          )

        supply = z
          .string()
          .regex(
            /^\d{2}$/,
            'Enter the place of supply state code',
          )
          .parse(
            text(
              'supply',
              purchaseConfig.state,
            ),
          )

        taxes = gst(
          baseCost,
          gstRateBps,
          supplierState !== supply,
        )

        tax = taxes.total

        const eligible = z
          .enum(['yes', 'no'])
          .parse(
            text('itcEligible', 'no'),
          )

        inputTax =
          eligible === 'yes'
            ? tax
            : 0

        if (inputTax > 0) {
          if (
            !/^\d{2}[A-Z0-9]{13}$/i.test(
              supplier?.gstin || '',
            ) ||
            !/^\d{2}[A-Z0-9]{13}$/i.test(
              purchaseConfig.gstin,
            ) ||
            !text('invoice')
          )
            throw new Error(
              'Input tax credit requires supplier GSTIN, business GSTIN and supplier invoice number',
            )
        }
      } else if (
        taxMode === 'non-gst'
      ) {
        taxReason = z
          .string()
          .min(
            3,
            'Enter the reason for non-GST treatment',
          )
          .max(250)
          .parse(text('taxReason'))

        gstRateBps = 0
        tax = 0
        inputTax = 0

        taxes = {
          cgst: 0,
          sgst: 0,
          igst: 0,
          total: 0,
        }
      }
    }

    // Non-recoverable GST forms part
    // of the inventory acquisition cost.

    const cost =
      baseCost + tax - inputTax

    const pendingMetal =
      type === 'purchase'
        ? weight('metalDue')
        : 0

    const agree = pendingMetal
      ? proportion(
          pendingMetal,
          positive(
            value('settlementRate'),
            'Enter an agreed settlement rate',
          ),
          1000,
        )
      : 0

    const paid =
      type === 'stock'
        ? 0
        : value('paid')

    amount = baseCost + tax

    if (paid + agree > amount)
      throw new Error(
        'Settlement exceeds invoice total',
      )

    if (mode === 'finished') {
      for (
        let index = 0;
        index < quantity;
        index++
      ) {
        const itemCost =
          proportion(
            cost,
            index + 1,
            quantity,
          ) -
          proportion(
            cost,
            index,
            quantity,
          )

        const item = addItem(
          index === 0
            ? id
            : crypto.randomUUID(),
          itemCost,
          supplier?.id ?? null,
          index === 0
            ? {}
            : {
                suffix:
                  '-' +
                  String(index + 1)
                    .padStart(2, '0'),
              },
        )

        ml(
          item.metal,
          'external',
          -item.fine,
        )
      }

      line('finished', cost)
    } else {
      const lot = await lotAt(
        metal,
        purity,
        mode,
      )

      changeLot(lot, fine, cost)

      ml(metal, 'raw', fine)
      ml(metal, 'external', -fine)

      line('raw', cost)
    }

    if (type === 'stock') {
      line('capital', -cost)
    } else {
      line('gstinput', inputTax)

      line(method, -paid)

      line(
        type === 'purchase'
          ? 'ap'
          : 'advance',
        -(amount - paid - agree),
        supplier?.id ?? null,
      )

      line(
        'ap-metal',
        -agree,
        supplier?.id ?? null,
      )

      if (pendingMetal) {
        ml(
          metal,
          'party',
          -pendingMetal,
          party,
        )

        ml(
          metal,
          'obligation',
          pendingMetal,
        )
      }

      if (
        type === 'purchase' &&
        text('invoice')
      )
        writes.push(
          q(
            'INSERT INTO supplier_invoices VALUES(?,?,?)',
            party,
            text('invoice'),
            id,
          ),
        )
    }

    description ||=
      type === 'exchange'
        ? 'Old ' +
          metal.toLowerCase() +
          ' exchange'
        : metal + ' acquisition'

    saved = {
      ...saved,
      fine,
      cost,
      tax,
      paid,
      credit: amount - paid,
      metal,
      purity,
      rate: value('rate'),
      pendingMetal,
      agreedValue: agree,
      mode,
      quantity,

      ...(type === 'purchase'
        ? {
                      pricingBasis: 'net',
            net:
              (
                weight('gross') -
                weight('stone') -
                weight('deductions')
              ) * quantity,
            taxMode,
            taxReason,
            gstRateBps,
            taxable: baseCost,
            taxes,
            inputTax,
            supply,
            supplierState,
            supplier,
            config: purchaseConfig,
            invoice: text('invoice'),
            discount,
          }
        : {}),
    }

  } else if (type === 'sale') {

    const customer = await mustParty('customer')
    
    const groupedSale = f.stockLines !== undefined
    const rows: Item[] = []
    type StockBalance = Pick<
      Item,
      'gross' | 'stone' | 'deductions' |
      'fine' | 'cost' | 'price'
    >

    const partialSales: Record<
      string,
      { before: StockBalance; after: StockBalance }
    > = {}

    if (groupedSale) {
      const groups = z.array(z.string().max(120))
        .min(1).max(40).parse(f.stockLines)

      const seen = new Set<string>()

      for (const group of groups) {
        const [metalText, purityText, weightText, ...parts] =
          group.split('|')

        const kind = z.enum(METALS).parse(metalText)
        const category = z.string().trim().min(1).max(80)
          .parse(parts.join('|'))

        const groupPurity = z.coerce.number()
          .int().min(1).max(1000).parse(purityText)

        const requested = positive(
          grams(weightText),
          'Enter sale weight'
        )

        const groupKey = JSON.stringify([
          kind, groupPurity, category
        ])

        if (seen.has(groupKey))
          throw new Error('Combine duplicate jewellery types')

        seen.add(groupKey)

        const stock = await all<Item>(
          db,
          `SELECT * FROM jewellery
           WHERE metal=? AND purity=? AND category=?
           AND status='Available'
           ORDER BY created_at,id`,
          kind, groupPurity, category
        )

        const available = stock.reduce(
          (sum, item) => sum + item.gross, 0
        )

        if (requested > available)
          throw new Error(
            'Insufficient stock for ' + category
          )

        let remaining = requested

        const combined: Item = {
          ...stock[0],
          name: category,
          sku: '',
          huid: '',
          gross: 0,
          stone: 0,
          deductions: 0,
          fine: 0,
          cost: 0,
          price: 0,
        }

        for (const item of stock) {
          if (!remaining) break

          const take = Math.min(remaining, item.gross)

          const stone = proportion(
            item.stone, take, item.gross
          )
          const deductions = proportion(
            item.deductions, take, item.gross
          )
          const fine = proportion(
            item.fine, take, item.gross
          )

          if (!fine || take <= stone + deductions)
            throw new Error('Check sale weight and purity')

          const cost = proportion(
            item.cost, fine, item.fine
          )
          const price = proportion(
            item.price, fine, item.fine
          )

          if (take === item.gross) {
            updateItem(item, 'Sold', -fine, -cost)
          } else {
            const before = {
              gross: item.gross,
              stone: item.stone,
              deductions: item.deductions,
              fine: item.fine,
              cost: item.cost,
              price: item.price,
            }

            const after = {
              gross: item.gross - take,
              stone: item.stone - stone,
              deductions: item.deductions - deductions,
              fine: item.fine - fine,
              cost: item.cost - cost,
              price: item.price - price,
            }

            if (
              after.fine <= 0 ||
              after.gross <= after.stone + after.deductions
            )
              throw new Error('Remaining weight is too small')

            guard(
              `SELECT 1 FROM jewellery
               WHERE id=? AND status='Available'
               AND gross=? AND stone=? AND deductions=?
               AND fine=? AND cost=? AND price=?`,
              item.id,
              before.gross,
              before.stone,
              before.deductions,
              before.fine,
              before.cost,
              before.price
            )

            writes.push(q(
              `UPDATE jewellery SET
               gross=?,stone=?,deductions=?,
               fine=?,cost=?,price=?
               WHERE id=?`,
              after.gross,
              after.stone,
              after.deductions,
              after.fine,
              after.cost,
              after.price,
              item.id
            ))

            move(
              item.id, null, null,
              -fine, -cost,
              'Available', 'Available'
            )

            partialSales[item.id] = { before, after }
          }

          combined.gross += take
          combined.stone += stone
          combined.deductions += deductions
          combined.fine += fine
          combined.cost += cost
          combined.price += price

          remaining -= take
        }

        rows.push(combined)
      }
    } else {
      const ids = z.array(reference)
        .min(1).max(40).parse(f.items)

      if (new Set(ids).size !== ids.length)
        throw new Error('Remove duplicate jewellery')

      const selected = await all<Item>(
        db,
        'SELECT * FROM jewellery WHERE id IN (' +
          ids.map(() => '?').join(',') + ')',
        ...ids
      )

      if (
        selected.length !== ids.length ||
        selected.some(item => item.status !== 'Available')
      )
        throw new Error(
          'An item is sold or unavailable. Refresh stock and try again.'
        )

      rows.push(...selected)
    }

    const config = await settings(db)
    const rate = value('rate'),
      silverRate = value('silverRate'),
      making = value('making'),
      stones = value('stoneValue'),
      discount = value('discount')
    const basis = z
      .enum(['fixed', 'gram', 'percent'])
      .parse(text('makingMode', 'fixed'))
    const items = rows.map((item) => {
      const itemRate = item.metal === 'Silver' ? silverRate : rate
      
      const metalValue = itemRate
        ? proportion(
            item.gross -
              item.stone -
              item.deductions,
            itemRate,
            1000,
          )
        : item.price

      const labour =
        basis === 'gram'
          ? proportion(item.gross - item.stone - item.deductions, making, 1000)
          : basis === 'percent'
            ? proportion(metalValue, making, 10000)
            : making
      if (!groupedSale)
  updateItem(item, 'Sold', -item.fine, -item.cost)
      ml(item.metal, 'finished', -item.fine)
      ml(item.metal, 'external', item.fine)
      return {
        ...item,
        metalValue,
        labour,
        rate: itemRate,
        net: item.gross - item.stone - item.deductions,
      }
    })
    const subtotal =
      items.reduce((sum, item) => sum + item.metalValue + item.labour, 0) +
      stones
    if (discount >= subtotal)
      throw new Error('Discount must be below the sale value')
    const taxable = subtotal - discount
    const taxMode = text('taxMode')
  ? z.enum(['gst', 'non-gst']).parse(text('taxMode'))
  : 'legacy'

const taxReason =
  taxMode === 'non-gst'
    ? z.string()
        .min(3, 'Enter the reason for non-GST treatment')
        .max(250)
        .parse(text('taxReason'))
    : ''

const supply = z
  .string()
  .regex(/^\d{2}$/)
  .parse(
    text(
      'supply',
      customer.gstin.slice(0, 2) || config.state,
    ),
  )

if (taxMode === 'gst' && !text('gst'))
  throw new Error('Enter the applicable GST rate')

const taxRate =
  taxMode === 'non-gst'
    ? 0
    : decimal(text('gst', config.gst), 2)

if (taxRate > 10000)
  throw new Error('Invalid GST rate')

const taxes = gst(
  taxable,
  taxRate,
  supply !== config.state,
)

amount = taxable + taxes.total
    const monetary = value('paid'),
      second = value('secondPaid')
    const secondMethod = z.enum(METHODS).parse(text('secondMethod', 'bank'))
    const exchange = text('exchange')
    const orderId = text('order')
    const order = orderId
      ? required(
          await one<Order>(db, 'SELECT * FROM orders WHERE id=?', orderId),
          'Order unavailable',
        )
      : null
    if (
      order &&
      (order.party_id !== party || order.status !== 'Ready for delivery')
    )
      throw new Error('Select a ready order for this customer')
    const exchangeRow = exchange
      ? required(
          await one<{ amount: number }>(
            db,
            `SELECT COALESCE(json_extract(t.data,'$.credit'),0) AS amount FROM transactions t WHERE t.id=? AND t.type='exchange' AND t.party_id=? AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id)`,
            exchange,
            party,
          ),
          'Exchange credit unavailable',
        )
      : null
    const exchangeCredit = exchangeRow?.amount ?? 0
    if (exchange)
      guard(
        `SELECT 1 FROM transactions t WHERE t.id=? AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) AND NOT EXISTS(SELECT 1 FROM transactions s WHERE s.type='sale' AND s.id<>? AND json_extract(s.data,'$.exchange')=t.id AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=s.id))`,
        exchange,
        id,
      )
    const cashCredit = exchangeCredit + (order?.credit ?? 0)
    const credit = cashCredit + (order?.advance_value ?? 0)
    const metalDue = weight('metalDue')
    const agreedValue = metalDue
      ? proportion(
          metalDue,
          positive(value('settlementRate'), 'Enter an agreed settlement rate'),
          1000,
        )
      : 0
    const due = amount - monetary - second - credit
    if (due < agreedValue)
      throw new Error('Payments and advances exceed the invoice total')
    if (metalDue) {
      ml(metal, 'party', metalDue, party)
      ml(metal, 'obligation', -metalDue)
    }
    if (order) {
      guard(
        "SELECT 1 FROM orders WHERE id=? AND status='Ready for delivery' AND credit=? AND advance_fine=?",
        order.id,
        order.credit,
        order.advance_fine,
      )
      await applyOrderMetal(order, false)
      writes.push(
        q(
          "UPDATE orders SET status='Delivered',credit=0,advance_fine=0,advance_value=0 WHERE id=?",
          order.id,
        ),
      )
    }
    line(method, monetary)
    line(secondMethod, second)
    line('advance', cashCredit, party)
    line('ar', due - agreedValue, party)
    line('ar-metal', agreedValue, party)
    line('sales', -taxable)
    line('cgst', -taxes.cgst)
    line('sgst', -taxes.sgst)
    line('igst', -taxes.igst)
    const cost = items.reduce((sum, item) => sum + item.cost, 0)
    pair('cogs', 'finished', cost)
    saved = {
  ...saved,
    items,
  partialSales,
        pricingBasis: 'net',
  taxable,
  taxes,
  taxMode,
  taxReason,
  gstRateBps: taxRate,
  cost,
      discount,
      stones,
      supply,
      paid: monetary + second,
      credit,
      due,
      dueMoney: due - agreedValue,
      metalDue,
      agreedValue,
      exchange,
      exchangeCredit,
      metal,
      order: orderId,
      orderCredit: order?.credit ?? 0,
      orderMetalFine: order?.advance_fine ?? 0,
      orderMetalCredit: order?.advance_value ?? 0,
      customer,
      config,
    }
    description ||= items.map((item) => item.name).join(', ')
  } else if (
    type === 'receipt' ||
    type === 'payment' ||
    type === 'metal-settlement'
  ) {
    const who = await mustParty()
    const direction = z
      .enum(['receive', 'pay'])
      .parse(text('direction', 'receive'))
    const incoming =
      type === 'receipt' ||
      (type === 'metal-settlement' && direction === 'receive')
    const account =
      (incoming ? 'ar' : 'ap') + (type === 'metal-settlement' ? '-metal' : '')
    const sign = incoming ? 1 : -1
    const monetaryQuery =
      'SELECT COALESCE(SUM(amount),0) FROM journal_lines WHERE account=? AND party_id=?'
    const metalValueQuery = `SELECT COALESCE(SUM(j.amount),0) FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id
      LEFT JOIN transactions original ON original.id=t.reverses
      WHERE j.account=? AND j.party_id=? AND COALESCE(json_extract(COALESCE(original.data,t.data),'$.metal'),
        json_extract(COALESCE(original.data,t.data),'$.request.metal'),'Gold')=?`
    const metalQuantityQuery = `SELECT COALESCE(SUM(m.fine),0) FROM metal_lines m JOIN transactions t ON t.id=m.transaction_id
      LEFT JOIN transactions original ON original.id=t.reverses
      WHERE m.account='party' AND m.party_id=? AND m.metal=? AND (${metalSide})=?`
    const monetary = type !== 'metal-settlement'
    const aggregated = monetary ? monetaryQuery : metalValueQuery
    const balanceArgs = monetary ? [account, who.id] : [account, who.id, metal]
    const balance =
      (
        await one<{ balance: number }>(
          db,
          'SELECT (' + aggregated + ') AS balance',
          ...balanceArgs,
        )
      )?.balance ?? 0
    if (type === 'metal-settlement') {
      const fine = positive(weight('fine'), 'Enter the fine metal quantity')
      amount = positive(convert(fine), 'Enter the agreed rate per fine gram')
      const metalArgs = [who.id, metal, direction]
      const pending =
        (
          await one<{ fine: number }>(
            db,
            'SELECT (' + metalQuantityQuery + ') AS fine',
            ...metalArgs,
          )
        )?.fine ?? 0
      if (fine > pending * sign)
        throw new Error('Settlement exceeds the outstanding metal balance')
      guard(
        'SELECT 1 WHERE (' + metalQuantityQuery + ')=?',
        ...metalArgs,
        pending,
      )
      const grade = z
        .enum(['raw', 'old', 'scrap', 'returned'])
        .parse(text('grade', 'raw'))
      const lot = await lotAt(metal, purity, grade)
      const cost = incoming ? amount : weightedCost(lot.cost, lot.fine, fine)
      const carrying = proportion(
        Math.max(0, balance * sign),
        fine,
        Math.abs(pending),
      )
      changeLot(lot, sign * fine, sign * cost)
      line('raw', sign * cost)
      line('adjust', sign * (carrying - cost))
      line(account, -sign * carrying, party)
      guard('SELECT 1 WHERE (' + aggregated + ')=?', ...balanceArgs, balance)
      ml(metal, 'party', -sign * fine, party)
      ml(metal, 'obligation', sign * fine)
      ml(metal, 'raw', sign * fine)
      ml(metal, 'external', -sign * fine)
      saved = { ...saved, fine, metal, rate: value('rate'), cost }
    } else {
      amount = positive(value('amount'), 'Enter the payment amount')
      line(method, sign * amount)
    }
    if (type !== 'metal-settlement') {
      if (amount > balance * sign)
        throw new Error('Payment exceeds the outstanding balance')
      guard(
        'SELECT 1 WHERE (' + aggregated + ')*?>=?',
        account,
        who.id,
        sign,
        amount,
      )
      
      line(account, -sign * amount, party)

      saved = {
        ...saved,
        config: await settings(db),
        partyDetails: {
          id: who.id,
          name: who.name,
          type: who.type,
          gstin: who.gstin,
          address: who.address,
        },
      }

    }
  } else if (type === 'job-issue') {
    const karigar = await mustParty('karigar')
    const lot = required(
      await one<Lot>(
        db,
        "SELECT * FROM raw_stock WHERE id=? AND grade<>'order-advance'",
        text('lot'),
      ),
      'Select raw stock',
    )
    const fine = fineWeight(weight('gross'), 0, 0, lot.purity)
    amount = weightedCost(lot.cost, lot.fine, fine)
    
    description = z.string().min(2).parse(
      description || lot.metal + ' issued to karigar'
    )
    const expected = z.iso.date().parse(
      text('expected') || date
    )

    changeLot(lot, -fine, -amount)
    writes.push(
      q(
        "INSERT INTO jobs(id,party_id,name,metal,expected,fine,cost,status) VALUES(?,?,?,?,?,?,?,'Open')",
        id,
        karigar.id,
        description,
        lot.metal,
        expected,
        fine,
        amount,
      ),
    )
    move(null, null, id, fine, amount, null, 'Open')
    pair('wip', 'raw', amount)
    ml(lot.metal, 'raw', -fine)
    ml(lot.metal, 'wip', fine, karigar.id)
    saved = { ...saved, job: id, metal: lot.metal, fine, expected }
  } else if (type === 'job-receive') {
    const karigar = await mustParty('karigar')
    const job = required(
      await one<Job>(
        db,
        "SELECT * FROM jobs WHERE id=? AND status='Open' AND party_id=?",
        text('job'),
        karigar.id,
      ),
      'Select an open job for this karigar',
    )
    const gross = weight('gross')
    const finished = gross
      ? fineWeight(gross, weight('stone'), weight('deductions'), purity)
      : 0
    const returned = weight('returned'),
      waste = weight('waste'),
      labour = value('labour'),
      paid = value('paid')
    const fine = finished + returned + waste
    if (paid > labour || (!finished && labour))
      throw new Error('Check labour and payment')
    if (waste && !text('notes'))
      throw new Error('Record the reason for approved wastage')
    amount = weightedCost(job.cost, job.fine, fine)
    const finishedCost = proportion(amount, finished, fine),
      returnCost = proportion(amount, finished + returned, fine) - finishedCost,
      wasteCost = amount - finishedCost - returnCost
    const closed = job.fine === fine
    guard(
      "SELECT 1 FROM jobs WHERE id=? AND status='Open' AND fine=? AND cost=?",
      job.id,
      job.fine,
      job.cost,
    )
    writes.push(
      q(
        'UPDATE jobs SET fine=fine-?,cost=cost-?,status=? WHERE id=?',
        fine,
        amount,
        closed ? 'Closed' : 'Open',
        job.id,
      ),
    )
    move(null, null, job.id, -fine, -amount, 'Open', closed ? 'Closed' : 'Open')
    if (finished)
      addItem(id, finishedCost + labour, null, { gross, metal: job.metal })
    if (returned)
      changeLot(await lotAt(job.metal, 1000, 'returned'), returned, returnCost)
    ml(job.metal, 'raw', returned)
    ml(job.metal, 'waste', waste)
    ml(job.metal, 'wip', -fine, party)
    line('wip', -amount)
    line('finished', finishedCost + labour)
    line('raw', returnCost)
    line('adjust', wasteCost)
    line(method, -paid)
    line('ap', -(labour - paid), party)
    saved = {
      ...saved,
      job: job.id,
      metal: job.metal,
      fine,
      finished,
      returned,
      waste,
      labour,
      paid,
    }
    description ||= job.name
  } else if (type === 'order') {
    const customer = await mustParty('customer')
    const expected = z.iso.date().parse(text('expected'))
    const gross = positive(weight('gross'), 'Enter estimated weight'),
      rate = positive(value('rate'), 'Enter agreed rate'),
      making = value('making')
    const karigar = text('karigar') || null
    if (karigar)
      required(
        await one(
          db,
          "SELECT id FROM parties WHERE id=? AND type='karigar'",
          karigar,
        ),
        'Select a valid karigar',
      )
    amount = proportion(fineWeight(gross, 0, 0, purity), rate, 1000) + making
    const credit = value('paid'),
      advanceFine = weight('metalAdvance')
    const advancePurity = z.coerce
      .number()
      .int()
      .min(1)
      .max(1000)
      .parse(text('advancePurity', '999'))
    const advanceRate = advanceFine
      ? positive(value('advanceRate'), 'Enter the agreed metal advance rate')
      : 0
    const advanceValue = proportion(advanceFine, advanceRate, 1000)
    if (credit + advanceValue > amount)
      throw new Error('Advance exceeds estimated order value')
    description = z.string().min(2).parse(description)
    writes.push(
      q(
        'INSERT INTO orders(id,party_id,name,metal,purity,weight,rate,making,expected,status,karigar_id,notes,credit,photo,rate_terms,advance_fine,advance_value,advance_purity) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',
        id,
        customer.id,
        description,
        metal,
        purity,
        gross,
        rate,
        making,
        expected,
        'Order received',
        karigar,
        text('notes'),
        credit,
        photo,
        text('rateTerms'),
        advanceFine,
        advanceValue,
        advancePurity,
      ),
    )
    if (advanceFine) {
      const lot = await lotAt(metal, advancePurity, 'order-advance')
      changeLot(lot, advanceFine, advanceValue)
      line('raw', advanceValue)
      line('advance-metal', -advanceValue, party)
      ml(metal, 'raw', advanceFine)
      ml(metal, 'external', -advanceFine)
      ml(metal, 'order-party', -advanceFine, party)
      ml(metal, 'obligation', advanceFine)
    }
    line(method, credit)
    line('advance', -credit, customer.id)
    saved = {
      ...saved,
      order: id,
      credit,
      expected,
      advanceFine,
      advanceValue,
      advanceRate,
      advancePurity,
    }
  } else if (type === 'order-status') {
    const who = await mustParty('customer')
    const order = required(
      await one<Order>(
        db,
        'SELECT * FROM orders WHERE id=? AND party_id=?',
        text('order'),
        who.id,
      ),
      'Order unavailable',
    )
    const status = z.enum(STATUSES).parse(text('status'))
    const transitions: Record<string, string[]> = {
      'Order received': ['Design approved', 'Cancelled'],
      'Design approved': ['In manufacturing', 'Cancelled'],
      'In manufacturing': ['Ready for delivery', 'Cancelled'],
      'Ready for delivery': ['Cancelled'],
    }
    if (!transitions[order.status]?.includes(status))
      throw new Error('This order status transition is unavailable')
    guard(
      'SELECT 1 FROM orders WHERE id=? AND status=? AND credit=?',
      order.id,
      order.status,
      order.credit,
    )
    const cancelled = status === 'Cancelled'
    const refund = cancelled ? order.credit : 0,
      refundFine = cancelled ? order.advance_fine : 0,
      refundValue = cancelled ? order.advance_value : 0
    if (cancelled) await applyOrderMetal(order, true)
    writes.push(
      q(
        'UPDATE orders SET status=?,credit=credit-?,advance_fine=advance_fine-?,advance_value=advance_value-? WHERE id=?',
        status,
        refund,
        refundFine,
        refundValue,
        order.id,
      ),
    )
    line('advance', refund, party)
    line(method, -refund)
    amount = refund
    saved = {
      ...saved,
      order: order.id,
      before: order.status,
      status,
      refund,
      refundFine,
      refundValue,
    }
  } else if (type === 'adjustment') {
    const mode = z
      .enum(['status', 'raw-gain', 'raw-loss', 'melt'])
      .parse(text('mode', 'status'))
    if (!text('notes'))
      throw new Error('Enter a reason for the stock adjustment')
    if (mode === 'raw-gain' || mode === 'raw-loss') {
      const fine = positive(weight('fine'), 'Enter a positive fine quantity')
      const lot = required(
        await one<Lot>(
          db,
          "SELECT * FROM raw_stock WHERE id=? AND grade<>'order-advance'",
          text('lot'),
        ),
        'Select a raw stock lot',
      )
      const sign = mode === 'raw-gain' ? 1 : -1
      amount =
        sign === 1 ? value('cost') : weightedCost(lot.cost, lot.fine, fine)
      changeLot(lot, sign * fine, sign * amount)
      ml(lot.metal, 'raw', sign * fine)
      ml(lot.metal, 'adjustment', -sign * fine)
      pair('raw', 'adjust', sign * amount)
      saved = { ...saved, fine, metal: lot.metal, mode }
      description =
        lot.metal + (sign === 1 ? ' stock count gain' : ' stock count loss')
    } else {
      const item = required(
        await one<Item>(db, 'SELECT * FROM jewellery WHERE id=?', text('item')),
        'Select jewellery',
      )
      const status =
        mode === 'melt'
          ? 'Melted'
          : z
              .enum(['Available', 'Reserved', 'Under repair', 'Returned'])
              .parse(text('status'))
      if (
        !['Available', 'Reserved', 'Under repair', 'Returned'].includes(
          item.status,
        ) ||
        item.status === status
      )
        throw new Error('Choose a valid new stock status')
      if (mode === 'melt') {
        if (item.status === 'Reserved')
          throw new Error('Release the jewellery reservation before melting')
        const lot = await lotAt(item.metal, item.purity, 'scrap')
        changeLot(lot, item.fine, item.cost)
        ml(item.metal, 'finished', -item.fine)
        ml(item.metal, 'raw', item.fine)
        pair('raw', 'finished', item.cost)
        amount = item.cost
      }
      updateItem(
        item,
        status,
        mode === 'melt' ? -item.fine : 0,
        mode === 'melt' ? -item.cost : 0,
      )
      description = item.name + ' → ' + status
    }
  } else if (type === 'opening') {
    const who = party ? await mustParty() : null
    amount = value('amount')
    const direction = z
      .enum(['receive', 'pay'])
      .parse(text('direction', 'receive'))
    const sign = direction === 'receive' ? 1 : -1
    if (who) {
      line(sign === 1 ? 'ar' : 'ap', amount * sign, who.id)
      line('capital', -amount * sign)
    } else pair(method, 'capital', amount)
    for (const kind of METALS) {
      const fine = weight(kind === 'Gold' ? 'gold' : 'silver')
      if (fine && !who)
        throw new Error('Select a party for metal opening balances')
      ml(kind, 'party', fine * sign, who?.id)
      ml(kind, 'obligation', -fine * sign)
    }
  } else {
    amount = positive(value('amount'), 'Enter an amount')
    if (type === 'transfer') {
      const destination = z.enum(METHODS).parse(text('destination', 'bank'))
      if (destination === method) throw new Error('Choose different accounts')
      pair(destination, method, amount)
    } else if (type === 'income') pair(method, 'income', amount)
    else if (type === 'capital') pair(method, 'capital', amount)
    else pair(type === 'expense' ? 'expense' : 'drawings', method, amount)
  }
  validateLedger(journal, metals)
  const ref =
    type.toUpperCase().replaceAll('-', '').slice(0, 4) +
    '-' +
    date.replaceAll('-', '').slice(2) +
    '-' +
    id.replaceAll('-', '').slice(-10).toUpperCase()
  try {
    await db.batch([
      q(
        'INSERT INTO transactions(id,reference,type,date,party_id,description,amount,method,data) VALUES(?,?,?,?,?,?,?,?,?)',
        id,
        ref,
        type,
        date,
        party ?? null,
        description || type.replaceAll('-', ' '),
        amount,
        method,
        JSON.stringify({ ...saved, journal, metals }),
      ),
      ...writes,
      ...journal.map((row) =>
        q(
          'INSERT INTO journal_lines(transaction_id,account,amount,party_id) VALUES(?,?,?,?)',
          id,
          row.account,
          row.amount,
          row.party,
        ),
      ),
      ...metals.map((row) =>
        q(
          'INSERT INTO metal_lines(transaction_id,metal,account,fine,party_id) VALUES(?,?,?,?,?)',
          id,
          row.metal,
          row.account,
          row.fine,
          row.party,
        ),
      ),
      q('DELETE FROM guards'),
      q('DELETE FROM drafts WHERE id=?', id),
      q('INSERT INTO audit(action,entity) VALUES(?,?)', 'Posted ' + type, ref),
    ])
  } catch (error) {
    const msg = String(error)
    if (msg.includes('guards') || msg.includes('ok=1'))
      throw new Error(
        'Balances or stock changed, or a linked credit was already used. Refresh and retry.',
      )
    if (msg.includes('UNIQUE')) {
      const existing = await one(
        db,
        'SELECT id FROM transactions WHERE id=?',
        id,
      )
      if (existing) return post(db, payload)
      throw new Error('Duplicate SKU, barcode or supplier invoice')
    }
    throw error
  }
  return { id, reference: ref }
}

type Original = {
  id: string
  reference: string
  type: string
  party_id: string | null
  amount: number
  method: string
  data: string
  reverses: string | null
  description: string
}
export async function reverse(db: D1Database, id: string, reason: string) {
  z.string().trim().min(4).max(500).parse(reason)
  const t = required(
    await one<Original>(db, 'SELECT * FROM transactions WHERE id=?', id),
    'Transaction unavailable',
  )
  if (t.reverses) throw new Error('A reversal cannot be reversed')
  const key = crypto.randomUUID(),
    ref = 'REV-' + key.replaceAll('-', '').slice(-10).toUpperCase()
  const data = JSON.parse(t.data)
  const q = (sql: string, ...args: unknown[]) => db.prepare(sql).bind(...args)
  const writes = [
    q(
      'INSERT INTO transactions(id,reference,type,date,party_id,description,amount,method,data,reverses) VALUES(?,?,?,?,?,?,?,?,?,?)',
      key,
      ref,
      'reversal',
      DAY(),
      t.party_id,
      'Reversal of ' + t.reference,
      -t.amount,
      t.method,
      JSON.stringify({ reason, original: t.reference }),
      id,
    ),
  ]
  const guard = (sql: string, ...args: unknown[]) =>
    writes.push(
      q(
        'INSERT INTO guards VALUES(CASE WHEN EXISTS(' +
          sql +
          ') THEN 1 ELSE 0 END)',
        ...args,
      ),
    )
  // Financial settlement balances and metal obligations share party accounts.
  if (t.party_id)
    guard(
      `SELECT 1 WHERE NOT EXISTS(
    SELECT 1 FROM transactions later JOIN transactions original ON original.id=?
    WHERE later.party_id=original.party_id AND later.rowid>original.rowid AND later.type IN ('receipt','payment','metal-settlement')
    AND EXISTS(SELECT 1 FROM journal_lines WHERE transaction_id=original.id AND account IN ('ar','ap','ar-metal','ap-metal'))
    AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=later.id)
  )`,
      id,
    )
  if (t.type === 'exchange')
    guard(
      `SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM transactions s WHERE s.type='sale' AND json_extract(s.data,'$.exchange')=? AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=s.id))`,
      id,
    )
  const movements = await all<{
    item_id: string | null
    lot_id: string | null
    job_id: string | null
    fine: number
    cost: number
    before_status: string | null
    after_status: string | null
  }>(
    db,
    'SELECT * FROM inventory_movements WHERE transaction_id=? ORDER BY id DESC',
    id,
  )
  for (const movement of movements) {
    const {
      item_id: item,
      lot_id: lot,
      job_id: job,
      fine,
      cost,
      before_status: before,
      after_status: after,
    } = movement
    // Subsequent active movements can depend on current status or weighted costs.
    const [column, value] = item
      ? ['item_id', item]
      : lot
        ? ['lot_id', lot]
        : ['job_id', job]
    guard(
      `SELECT 1 WHERE NOT EXISTS(SELECT 1 FROM inventory_movements m JOIN transactions t ON t.id=m.transaction_id
      WHERE m.${column}=? AND t.rowid>(SELECT rowid FROM transactions WHERE id=?) AND t.type<>'reversal'
      AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id))`,
      value,
      id,
    )
    
    if (item) {
      const partial = data.partialSales?.[item]

      if (partial) {
        const previous = partial.before
        const current = partial.after

        guard(
          `SELECT 1 FROM jewellery
           WHERE id=? AND status=?
           AND gross=? AND stone=? AND deductions=?
           AND fine=? AND cost=? AND price=?`,
          item,
          after,
          current.gross,
          current.stone,
          current.deductions,
          current.fine,
          current.cost,
          current.price
        )

        writes.push(q(
          `UPDATE jewellery SET
           gross=?,stone=?,deductions=?,
           fine=?,cost=?,price=?,status=?
           WHERE id=?`,
          previous.gross,
          previous.stone,
          previous.deductions,
          previous.fine,
          previous.cost,
          previous.price,
          before,
          item
        ))
      } else {
        guard(
          'SELECT 1 FROM jewellery WHERE id=? AND status=?',
          item, after
        )

        writes.push(q(
          'UPDATE jewellery SET status=? WHERE id=?',
          before ?? 'Reversed',
          item
        ))
      }
    }

    if (lot)
      writes.push(
        q(
          'UPDATE raw_stock SET fine=fine-?,cost=cost-? WHERE id=?',
          fine,
          cost,
          lot,
        ),
      )
    if (job) {
      guard('SELECT 1 FROM jobs WHERE id=? AND status=?', job, after)
      writes.push(
        q(
          'UPDATE jobs SET fine=fine-?,cost=cost-?,status=? WHERE id=?',
          fine,
          cost,
          before ?? 'Reversed',
          job,
        ),
      )
    }
    writes.push(
      q(
        'INSERT INTO inventory_movements(transaction_id,item_id,lot_id,job_id,fine,cost,before_status,after_status) VALUES(?,?,?,?,?,?,?,?)',
        key,
        item,
        lot,
        job,
        -fine,
        -cost,
        after,
        before ?? (lot ? null : 'Reversed'),
      ),
    )
  }
  if (data.order) {
    if (t.type === 'sale') {
      guard(
        "SELECT 1 FROM orders WHERE id=? AND status='Delivered'",
        data.order,
      )
      writes.push(
        q(
          "UPDATE orders SET status='Ready for delivery',credit=?,advance_fine=?,advance_value=? WHERE id=?",
          data.orderCredit,
          data.orderMetalFine ?? 0,
          data.orderMetalCredit ?? 0,
          data.order,
        ),
      )
    } else if (t.type === 'order-status') {
      guard(
        'SELECT 1 FROM orders WHERE id=? AND status=?',
        data.order,
        data.status,
      )
      writes.push(
        q(
          'UPDATE orders SET status=?,credit=credit+?,advance_fine=advance_fine+?,advance_value=advance_value+? WHERE id=?',
          data.before,
          data.refund,
          data.refundFine ?? 0,
          data.refundValue ?? 0,
          data.order,
        ),
      )
    } else if (t.type === 'order') {
      guard(
        "SELECT 1 FROM orders WHERE id=? AND status='Order received' AND credit=?",
        data.order,
        data.credit,
      )
      writes.push(
        q(
          "UPDATE orders SET status='Reversed',credit=0,advance_fine=0,advance_value=0 WHERE id=?",
          data.order,
        ),
      )
    }
  }
  writes.push(
    q('DELETE FROM supplier_invoices WHERE transaction_id=?', id),
    q(
      'INSERT INTO journal_lines(transaction_id,account,amount,party_id) SELECT ?,account,-amount,party_id FROM journal_lines WHERE transaction_id=?',
      key,
      id,
    ),
    q(
      'INSERT INTO metal_lines(transaction_id,metal,account,fine,party_id) SELECT ?,metal,account,-fine,party_id FROM metal_lines WHERE transaction_id=?',
      key,
      id,
    ),
    q('DELETE FROM guards'),
    q(
      'INSERT INTO audit(action,entity) VALUES(?,?)',
      'Reversed ' + t.reference,
      ref,
    ),
  )
  try {
    await db.batch(writes)
  } catch (error) {
    if (/CHECK|UNIQUE/.test(String(error)))
      throw new Error(
        'Already reversed or dependent activity exists. Reverse downstream transactions first.',
      )
    throw error
  }
  return { id: key, reference: ref }
}
