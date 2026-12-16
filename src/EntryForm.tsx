import { useRef, useState, type FormEvent } from 'react'
import { Search, X } from 'lucide-react'
import { Field, ProductPhoto, Select } from './components'
import {
  api,
  day,
  FIELD_CATEGORIES,
  grams,
  INR,
  METHOD_OPTIONS,
  num,
  offset,
  rate1000,
  str,
  title,
  type Row,
  type Snapshot,
} from './data'
export type EntryState = {
  kind: string
  fields?: Record<string, string>
  party?: string
  items?: string[]
  draftId?: string
  date?: string
}
type Spec = {
  key: string
  label: string
  type?: string
  options?: readonly (readonly [string, string])[]
  required?: boolean
}
const field = (
  key: string,
  label: string,
  type = 'text',
  required = false,
): Spec => ({ key, label, type, required })
const drop = (
  key: string,
  label: string,
  options: readonly (readonly [string, string])[],
  required = false,
): Spec => ({ key, label, options, required })
const opts = (values: readonly string[]) => values.map((v) => [v, v] as const)
const amount = (key: string, label: string) => field(key, label, 'money')
const weight = (key: string, label: string) => field(key, label, 'weight')
const method = drop('method', 'Payment account', METHOD_OPTIONS)
const metal = drop('metal', 'Metal', opts(['Gold', 'Silver']))
const purity = field('purity', 'Purity (‰)', 'integer')
const name = field('name', 'Description')
const gross = weight('gross', 'Gross weight (g)')
const rate = amount('rate', 'Agreed rate (₹ per 1.000 fine g)')
const paid = amount('paid', 'Amount paid / received (₹)')
const fullItem = [
  field('sku', 'SKU'),
  field('barcode', 'Barcode'),
  drop('category', 'Category', opts(FIELD_CATEGORIES)),
  amount('price', 'Suggested price (₹)'),
  field('huid', 'HUID / hallmark'),
  field('location', 'Stock location'),
  field('photoFile', 'Jewellery photograph', 'file'),
]
const geometry = [
  metal,
  purity,
  gross,
  weight('stone', 'Stone weight (g)'),
  weight('deductions', 'Other deductions (g)'),
]
const moneyFields = [name, amount('amount', 'Amount (₹)'), method]
const direction = drop('direction', 'Direction', [
  ['receive', 'Receive / receivable'],
  ['pay', 'Pay / payable'],
])
const dueFields = [
  weight('metalDue', 'Fine metal due (g)'),
  amount('settlementRate', 'Agreed settlement rate (₹ / fine g)'),
]
const labels: Record<string, string> = {
  sale: 'New sale',
  purchase: 'New purchase',
  exchange: 'Old gold or silver exchange',
  stock: 'Add jewellery',
  receipt: 'Receive customer payment',
  payment: 'Make supplier payment',
  income: 'Record income',
  expense: 'Record expense',
  capital: 'Owner capital',
  drawings: 'Owner drawings',
  transfer: 'Transfer between accounts',
  'metal-settlement': 'Metal settlement',
    'job-issue': 'Give metal to karigar',
  'job-receive': 'Receive metal from karigar',
  order: 'Create customer order',
  'order-status': 'Update customer order',
  adjustment: 'Adjust jewellery status',
  opening: 'Opening balance',
}
export const entryTitle = (kind: string) => labels[kind] || title(kind)
export default function EntryForm({
  entry,
  data,
  save,
  draftSaved,
  cancel,
}: {
  entry: EntryState
  data: Snapshot
  save: (id: string) => void
  draftSaved: () => void
  cancel: () => void
}) {
  const { kind } = entry
  const initial = {
    metal: 'Gold',
    purity: '916',
    method: 'cash',
    secondMethod: 'bank',
    mode: kind === 'adjustment' ? 'status' : 'finished',
    category: 'Rings',
    direction: 'receive',
    destination: 'bank',
    expected: offset(7),
        ...(
      kind === 'sale' ||
      kind === 'purchase'
        ? {
            taxMode:
              kind === 'purchase' &&
              entry.fields &&
              !entry.fields.taxMode
                ? 'legacy'
                : 'gst',
            gst: data.settings.gst || '3',
            itcEligible: 'no',
          }
        : {}
    ),

    ...entry.fields,
  }
  const [fields, setFields] = useState<Record<string, string>>(initial)
  
  const jewelleryTypes = [...new Set([
    ...FIELD_CATEGORIES,
    'Tops',
    ...data.items.map(r => str(r.category)),
  ])].filter(Boolean).sort()

  const [customCategory, setCustomCategory] =
    useState(!jewelleryTypes.includes(fields.category))

  const [party, setParty] = useState(entry.party || '')
  const [localParties, setLocalParties] = useState<Row[]>([])
  const [createCustomer, setCreateCustomer] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [partySearch, setPartySearch] = useState('')
  const [postedDate, setDate] = useState(entry.date || day())
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>(entry.items || [])
  
  const legacySale =
    Boolean(entry.items?.length) &&
    !Array.isArray(entry.fields?.stockLines)

  const [stockLines, setStockLines] = useState<string[]>(
    Array.isArray(entry.fields?.stockLines)
      ? entry.fields.stockLines.map(String)
      : []
  )

  const [saleMetal, setSaleMetal] = useState('Gold')
  const [saleGroup, setSaleGroup] = useState('')
  const [saleWeight, setSaleWeight] = useState('')

  const [photo, setPhoto] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(entry.draftId || crypto.randomUUID())
  const photoUrl = useRef(entry.fields?.photo || '')
  
  const set = (key: string, value: string) =>
    setFields((prev) => {
      const next = { ...prev, [key]: value }

      if (key === 'metal') {
        next.purity = value === 'Silver' ? '925' : '916'

        if (kind === 'job-issue') {
          next.lot = ''
        }
      }

      if (key === 'job' && kind === 'job-receive') {
        const job = data.jobs.find(
          r => str(r.id) === value
        )

        if (job) {
          next.metal = str(job.metal)
          next.purity =
            job.metal === 'Silver' ? '925' : '916'
        }
      }

      return next
    })

  const partyKinds: Record<string, string[]> = {
    sale: ['customer'],
    exchange: ['customer'],
    purchase: ['supplier'],
    receipt: ['customer', 'supplier', 'karigar'],
    payment: ['supplier', 'karigar', 'customer'],
    'metal-settlement': ['customer', 'supplier', 'karigar'],
    'job-issue': ['karigar'],
    'job-receive': ['karigar'],
    order: ['customer'],
    'order-status': ['customer'],
    opening: ['customer', 'supplier', 'karigar'],
  }
  const partyType = partyKinds[kind]
  const parties = [...localParties, ...data.parties].filter(
    (p) =>
      partyType?.includes(str(p.type)) &&
      (p.id === party ||
        str(p.name).toLowerCase().includes(partySearch.toLowerCase())),
  )
  const orders = data.orders.filter(
    (r) => r.party_id === party && r.status === 'Ready for delivery',
  )
  const credits = data.history.filter(
    (r) =>
      r.type === 'exchange' &&
      r.party_id === party &&
      r.status === 'Posted' &&
      !r.applied,
  )
  
  const taxMode = fields.taxMode || ''

  const selectedParty = [
    ...localParties,
    ...data.parties,
  ].find((p) => p.id === party)

  const partyState = str(
    selectedParty?.gstin,
  ).slice(0, 2)

  const supply =
    fields.supply ??
    (
      kind === 'purchase'
        ? data.settings.state
        : partyState || data.settings.state
    )

  const supplierState =
    fields.supplierState ?? partyState

  const legacyPurchase =
    kind === 'purchase' &&
    Boolean(
      entry.fields &&
      (
        !entry.fields.taxMode ||
        entry.fields.taxMode === 'legacy'
      ),
    )

  const taxFields: Spec[] = [
    drop(
      'taxMode',
      'Tax treatment',
      [
        ['gst', 'GST transaction'],
        ['non-gst', 'Non-GST (where applicable)'],
        ...(legacyPurchase
          ? [
              [
                'legacy',
                'Existing manual input tax',
              ] as const,
            ]
          : []),
      ],
      true,
    ),

    ...(taxMode === 'gst'
      ? [
          field(
            'gst',
            'GST percentage (%)',
            'money',
            true,
          ),

          ...(kind === 'purchase'
            ? [
                field(
                  'supplierState',
                  'Supplier state code',
                  'text',
                  true,
                ),
              ]
            : []),

          field(
            'supply',
            'Place of supply (state code)',
            'text',
            true,
          ),

          ...(kind === 'purchase'
            ? [
                drop(
                  'itcEligible',
                  'Input tax credit eligibility',
                  [
                    ['yes', 'Eligible for ITC'],
                    ['no', 'Not eligible for ITC'],
                  ],
                  true,
                ),
              ]
            : []),
        ]
      : taxMode === 'non-gst'
        ? [
            field(
              'taxReason',
              'Reason for non-GST treatment',
              'text',
              true,
            ),

            ...(kind === 'sale'
              ? [
                  field(
                    'supply',
                    'Place of supply (state code)',
                    'text',
                    true,
                  ),
                ]
              : []),
          ]
        : taxMode === 'legacy' &&
            legacyPurchase
          ? [
              amount(
                'tax',
                'Existing input tax (₹)',
              ),
            ]
          : []),
  ]

  const spec: Record<string, Spec[]> = {

    sale: [
      
      amount('rate', 'Gold rate (₹ / net g)'),
      amount('silverRate', 'Silver rate (₹ / net g)'),

      drop('makingMode', 'Making charge basis', [
        ['fixed', 'Fixed per piece'],
        ['gram', 'Per net gram'],
        ['percent', 'Percent of metal value'],
      ]),
      amount('making', 'Making charge / percentage'),
      amount('stoneValue', 'Stone charges (₹)'),
      
      amount('discount', 'Invoice discount (₹)'),
      ...taxFields,
            field('transport', 'Transport'),
      field('grNo', 'GR number'),
      drop(
        'exchange',
        'Exchange credit',
        credits.map((r) => [
          str(r.id),
          str(r.reference) + ' · ' + INR(r.credit),
        ]),
      ),

      drop(
        'order',
        'Ready order',
        orders.map((r) => [
          str(r.id),
          str(r.name) + ' · ' + INR(num(r.credit) + num(r.advance_value)),
        ]),
      ),
      paid,
      method,
      amount('secondPaid', 'Second payment (₹)'),
      drop('secondMethod', 'Second payment account', METHOD_OPTIONS),
      metal,
      ...dueFields,
    ],
    purchase: [
      name,
      field('invoice', 'Supplier invoice no.'),
      drop('mode', 'Purchase type', [
        ['finished', 'Finished jewellery'],
        ['raw', 'Raw metal'],
        ['old', 'Old jewellery'],
        ['scrap', 'Scrap'],
      ]),
      ...(fields.mode === 'finished'
        ? [field('quantity', 'Quantity of identical pieces', 'integer')]
        : []),
      ...geometry,
            amount('rate', 'Agreed rate (₹ per net g)'),
      amount('making', 'Making charges (₹)'),
      amount('stoneValue', 'Stone charges (₹)'),
      amount('charges', 'Other charges (₹)'),
      amount('discount', 'Discount (₹)'),
      ...taxFields,
      paid,
      method,
      ...dueFields,
      ...(fields.mode === 'finished' ? fullItem : []),
    ],
    exchange: [
      name,
      ...geometry,
      rate,
      amount('discount', 'Testing and other deductions (₹)'),
      paid,
      method,
    ],
    
    stock: [
      metal,
      field('category', 'Jewellery type', 'text', true),
      field('gross', 'Total weight (g)', 'weight', true),
      purity,
      field('cost', 'Total acquisition cost (₹)', 'money', true),
    ],

    receipt: moneyFields,
    payment: moneyFields,
    income: moneyFields,
    expense: moneyFields,
    capital: moneyFields,
    drawings: moneyFields,
    transfer: [
      ...moneyFields,
      drop('destination', 'To account', METHOD_OPTIONS),
    ],
    'metal-settlement': [
      name,
      direction,
      metal,
      purity,
      weight('fine', 'Fine amount (g)'),
      rate,
      drop(
        'grade',
        'Raw stock grade',
        opts(['raw', 'old', 'scrap', 'returned']),
      ),
    ],
    
    'job-issue': [
      metal,
      drop(
        'lot',
        'Available metal stock',
        data.lots
          .filter((r) =>
            r.grade !== 'order-advance' &&
            r.metal === fields.metal &&
            num(r.fine) > 0
          )
          .map((r) => [
            str(r.id),
            str(r.metal) + ' · ' +
            r.purity + '‰ · ' +
            grams(r.fine) + ' fine',
          ]),
        true,
      ),
      weight('gross', 'Weight given (g)'),
    ],

    
    'job-receive': [
      drop(
        'job',
        'Metal previously given',
        data.jobs
          .filter((r) =>
            r.party_id === party &&
            r.status === 'Open'
          )
          .map((r) => [
            str(r.id),
            str(r.metal) + ' · Pending ' +
            grams(r.fine) + ' fine',
          ]),
        true,
      ),
      weight('returned', 'Metal received (fine g)'),
      weight('gross', 'Finished jewellery weight (g), if any'),
      ...(Number(fields.gross || 0) > 0
        ? [
            field('category', 'Jewellery type', 'text', true),
            purity,
            weight('stone', 'Stone weight (g)'),
            weight('deductions', 'Other deductions (g)'),
          ]
        : []),
            weight('waste', 'Approved fine wastage (g), if any'),
      amount('labour', 'Labour charges (₹), if any'),
      paid,
      method,
    ],

    order: [
      field('name', 'Design / order description', 'text', true),
      metal,
      purity,
      weight('gross', 'Estimated weight (g)'),
      rate,
      amount('making', 'Estimated making costs (₹)'),
      amount('paid', 'Monetary advance (₹)'),
      method,
      weight('metalAdvance', 'Metal advance (fine g)'),
      field('advancePurity', 'Advance lot purity (‰)', 'integer'),
      amount('advanceRate', 'Agreed advance rate (₹ / fine g)'),
      field('expected', 'Expected delivery', 'date', true),
      drop(
        'karigar',
        'Assigned karigar',
        data.parties
          .filter((r) => r.type === 'karigar')
          .map((r) => [str(r.id), str(r.name)]),
      ),
      field('rateTerms', 'Rate-lock terms'),
      field('photoFile', 'Design photo', 'file'),
    ],
    'order-status': [
      drop(
        'order',
        'Customer order',
        data.orders
          .filter(
            (r) =>
              r.party_id === party &&
              !['Delivered', 'Cancelled'].includes(str(r.status)),
          )
          .map((r) => [str(r.id), str(r.name) + ' · ' + r.status]),
        true,
      ),
      drop(
        'status',
        'Next status',
        opts([
          'Design approved',
          'In manufacturing',
          'Ready for delivery',
          'Cancelled',
        ]),
        true,
      ),
      method,
    ],
    adjustment: [
      drop('mode', 'Adjustment type', [
        ['status', 'Change jewellery status'],
        ['melt', 'Transfer jewellery to scrap'],
        ['raw-gain', 'Raw stock count gain'],
        ['raw-loss', 'Raw stock count loss'],
      ]),
      ...(fields.mode?.startsWith('raw-')
        ? [
            drop(
              'lot',
              'Raw metal lot',
              data.lots
                .filter((r) => r.grade !== 'order-advance')
                .map((r) => [
                  str(r.id),
                  str(r.metal) + ' · ' + r.purity + '‰ · ' + r.grade,
                ]),
              true,
            ),
            weight('fine', 'Fine metal adjustment (g)'),
            ...(fields.mode === 'raw-gain'
              ? [amount('cost', 'Acquisition value of gain (₹)')]
              : []),
          ]
        : [
            drop(
              'item',
              'Jewellery',
              data.items
                .filter((r) =>
                  [
                    'Available',
                    'Reserved',
                    'Under repair',
                    'Returned',
                  ].includes(str(r.status)),
                )
                .map((r) => [str(r.id), r.sku + ' · ' + r.name]),
              true,
            ),
            ...(fields.mode === 'melt'
              ? []
              : [
                  drop(
                    'status',
                    'New stock status',
                    opts(['Available', 'Reserved', 'Under repair', 'Returned']),
                    true,
                  ),
                ]),
          ]),
    ],
    opening: [
      name,
      amount('amount', 'Money balance (₹)'),
      method,
      direction,
      weight('gold', 'Fine gold balance (g)'),
      weight('silver', 'Fine silver balance (g)'),
    ],
  }
  
  const available = data.items.filter(
    r => r.status === 'Available'
  )

  const groupMap = new Map<string, {
    key: string
    metal: string
    category: string
    purity: string
    gross: number
    rows: Row[]
  }>()

  for (const row of available) {
    const m = str(row.metal)
    const c = str(row.category)
    const p = str(row.purity)
    const key = [m, p, c].join('|')

    const group = groupMap.get(key) || {
      key,
      metal: m,
      category: c,
      purity: p,
      gross: 0,
      rows: [],
    }

    group.gross += num(row.gross)
    group.rows.push(row)
    groupMap.set(key, group)
  }

  const groups = [...groupMap.values()].sort(
    (a, b) => a.category.localeCompare(b.category)
  )

  const groupedCurrent: Row[] = []

  for (const line of stockLines) {
    const [m, p, w, ...c] = line.split('|')
    const key = [m, p, c.join('|')].join('|')
    const group = groupMap.get(key)
    let remaining = Math.round(Number(w) * 1000)

    if (
      !group ||
      !Number.isSafeInteger(remaining) ||
      remaining <= 0 ||
      remaining > group.gross
    ) continue

    const combined = {
      id: key,
      name: group.category,
      metal: m,
      purity: Number(p),
      gross: 0,
      stone: 0,
      deductions: 0,
      fine: 0,
      price: 0,
    }

    const fifo = [...group.rows].sort((a, b) => {
      const ak = str(a.created_at) + '|' + str(a.id)
      const bk = str(b.created_at) + '|' + str(b.id)
      return ak < bk ? -1 : ak > bk ? 1 : 0
    })

    for (const row of fifo) {
      if (!remaining) break

      const g = num(row.gross)
      const take = Math.min(remaining, g)
      if (g <= 0 || num(row.fine) <= 0) continue

      const fineTaken = Math.round(
        num(row.fine) * take / g
      )

      combined.gross += take
      combined.stone += Math.round(
        num(row.stone) * take / g
      )
      combined.deductions += Math.round(
        num(row.deductions) * take / g
      )
      combined.fine += fineTaken
      combined.price += Math.round(
        num(row.price) * fineTaken / num(row.fine)
      )

      remaining -= take
    }

    if (!remaining) groupedCurrent.push(combined)
  }

  const current = legacySale
    ? selected
        .map(id => available.find(r => r.id === id))
        .filter((r): r is Row => !!r)
    : groupedCurrent

  const options = available
    .filter(
      (r) =>
        !selected.includes(str(r.id)) &&
        [r.name, r.sku, r.barcode].some((v) =>
          str(v).toLowerCase().includes(search.toLowerCase()),
        ),
    )
    .slice(0, search ? 15 : 8)
  const numeric = (key: string) => Number(fields[key] || 0)
  const asMoney = (key: string) => Math.round(numeric(key) * 100)
  const asWeight = (key: string) => Math.round(numeric(key) * 1000)
  const net = Math.max(
    0,
    asWeight('gross') - asWeight('stone') - asWeight('deductions'),
  )
  const quantity =
    kind === 'purchase' && fields.mode === 'finished'
      ? Math.max(1, numeric('quantity'))
      : 1
  const fine = Math.round((net * numeric('purity')) / 1000) * quantity
    const purchaseBase =
    kind === 'stock'
      ? asMoney('cost')
      : Math.round(
          
          (
            (kind === 'purchase'
              ? net * quantity
              : fine) *
            asMoney('rate')
          ) / 1000,

        ) +
        asMoney('making') +
        asMoney('stoneValue') +
        asMoney('charges') -
        asMoney('discount')

  const gstRateBps = Math.max(
    0,
    Math.min(10000, asMoney('gst') || 0),
  )

  const purchaseTax =
    kind === 'purchase'
      ? taxMode === 'gst'
        ? Math.round(
            Math.max(0, purchaseBase) *
              gstRateBps / 10000,
          )
        : taxMode === 'legacy'
          ? asMoney('tax')
          : 0
      : 0

  const estimated = purchaseBase + purchaseTax
  const taxable = current.reduce(
    (sum, row) => {
      const negotiated = asMoney(row.metal === 'Silver' ? 'silverRate' : 'rate')
      const value = negotiated
        
        ? Math.round(
            (
              num(row.gross) -
              num(row.stone) -
              num(row.deductions)
            ) * negotiated / 1000,
          )

        : num(row.price)
      return (
        sum +
        value +
        (fields.makingMode === 'gram'
          ? Math.round(
              ((num(row.gross) - num(row.stone) - num(row.deductions)) *
                asMoney('making')) /
                1000,
            )
          : fields.makingMode === 'percent'
            ? Math.round((value * asMoney('making')) / 10000)
            : asMoney('making'))
      )
    },
    asMoney('stoneValue') - asMoney('discount'),
  )
    const saleTax =
    taxMode === 'gst'
      ? Math.round(
          Math.max(0, taxable) * gstRateBps / 10000,
        )
      : 0

  const saleTotal = taxable + saleTax

  const totalTax =
    kind === 'purchase'
      ? purchaseTax
      : saleTax

  const interstate =
    kind === 'purchase'
      ? supplierState !== supply
      : data.settings.state !== supply

  const cgst = interstate
    ? 0
    : Math.floor(totalTax / 2)

  const sgst = interstate
    ? 0
    : totalTax - cgst

  const igst = interstate
    ? totalTax
    : 0
  async function addCustomer() {
    setError('')
    setBusy(true)
    try {
      const { id } = await api<{ id: string }>('parties', {
        type: 'customer',
        name: customerName,
        phone: customerPhone,
      })
      setLocalParties((previous) => [
        { id, type: 'customer', name: customerName },
        ...previous,
      ])
      setParty(id)
      setPartySearch('')
      setCustomerName('')
      setCustomerPhone('')
      setCreateCustomer(false)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  async function submit(e?: FormEvent) {
    e?.preventDefault()
    const draft = !e
    setError('')
    setBusy(true)
    try {
      
      if (kind === 'sale' && !draft) {
        const count = legacySale
          ? selected.length
          : stockLines.length

        if (!count)
          throw new Error('Add at least one item to the invoice')

        if (current.length !== count)
          throw new Error('Stock changed. Check invoice weights')
      }

      
      const values: Record<string, string | string[]> = {
        ...fields,
      }
      
      if (
        kind === 'stock' ||
        (kind === 'job-receive' && Number(fields.gross || 0) > 0)
      ) {
        values.name = fields.category || 'Other jewellery'
      }

      if (kind === 'job-issue') {
        delete values.expected
      }


      if (kind === 'sale' || kind === 'purchase') {
        if (!draft) {
          if (!['gst', 'non-gst', 'legacy'].includes(taxMode))
            throw new Error('Select the tax treatment')

          if (taxMode === 'gst') {
            const enteredRate = String(fields.gst ?? '').trim()

            if (
              !/^\d{1,3}(\.\d{1,2})?$/.test(enteredRate) ||
              Number(enteredRate) > 100
            )
              throw new Error('Enter a valid GST percentage')

            if (!/^\d{2}$/.test(supply))
              throw new Error('Enter the place of supply state code')

            if (
              kind === 'purchase' &&
              !/^\d{2}$/.test(supplierState)
            )
              throw new Error('Enter the supplier state code')
          }

          if (
            taxMode === 'non-gst' &&
            (fields.taxReason || '').trim().length < 3
          )
            throw new Error(
              'Enter the reason for non-GST treatment',
            )
        }

        if (taxMode === 'legacy') {
          delete values.taxMode
          delete values.gst
          delete values.taxReason
          delete values.itcEligible
          delete values.supplierState
          delete values.supply
        } else {
          values.taxMode = taxMode
          delete values.tax

          if (taxMode === 'gst') {
            values.gst = fields.gst
            values.supply = supply

            delete values.taxReason

            if (kind === 'purchase') {
              values.supplierState = supplierState
              values.itcEligible =
                fields.itcEligible || 'no'
            }
          } else if (taxMode === 'non-gst') {
            delete values.gst
            delete values.itcEligible
            delete values.supplierState

            if (kind === 'sale')
              values.supply = supply
            else
              delete values.supply
          }
        }
      }

      for (const key of Object.keys(values))
        if (!values[key]) delete values[key]

      if (photo && !photoUrl.current)
        photoUrl.current = (await api<{ url: string }>('photo', photo)).url
      if (photoUrl.current) values.photo = photoUrl.current
      
      if (kind === 'sale') {
        if (legacySale) {
          values.items = selected
          delete values.stockLines
        } else {
          values.stockLines = stockLines
          delete values.items
        }
      }

      const result = await api<{ id: string }>(
        draft ? 'drafts' : 'transactions',
        {
          id: requestId.current,
          type: kind,
          date: postedDate,
          party: party || undefined,
          fields: values,
        },
      )
      if (draft) draftSaved()
      else save(result.id)
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <form className="entry-form" onSubmit={submit}>
      <div className="form-grid">
        <Field label="Transaction date">
          <input
            required
            type="date"
            value={postedDate}
            onChange={(e) => setDate(e.target.value)}
          />
        </Field>
        {partyType && (
          <Field label={partyType.length === 1 ? title(partyType[0]) : 'Party'}>
            <input
              className="party-search"
              aria-label="Filter parties"
              placeholder="Filter parties"
              value={partySearch}
              onChange={(e) => setPartySearch(e.target.value)}
            />
            <Select
              aria-label={
                partyType.length === 1 ? title(partyType[0]) : 'Party'
              }
              required={kind !== 'opening'}
              value={party}
              onChange={(e) => {
                setParty(e.target.value)
                setFields((prev) => {
  const next: Record<string, string> = {
    ...prev,
    order: '',
    job: '',
    exchange: '',
  }

  if (kind === 'sale' || kind === 'purchase') {
    delete next.supply
    delete next.supplierState
  }

  return next
})
              }}
            >
              <option value="">
                {kind === 'opening' ? 'No party (cash/bank)' : 'Select a party'}
              </option>
              {parties.map((p) => (
                <option key={p.id} value={str(p.id)}>
                  {p.name}
                </option>
              ))}
            </Select>
          </Field>
        )}
      </div>
      {kind === 'sale' && (
        <div className="inline-customer">
          {createCustomer ? (
            <>
              <div className="form-grid">
                <Field label="New customer name">
                  <input
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                  />
                </Field>
                <Field label="Mobile">
                  <input
                    type="tel"
                    value={customerPhone}
                    onChange={(e) => setCustomerPhone(e.target.value)}
                  />
                </Field>
              </div>
              <div className="button-row">
                <button
                  type="button"
                  className="button subtle"
                  onClick={() => setCreateCustomer(false)}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  className="button primary"
                  disabled={busy || customerName.trim().length < 2}
                  onClick={addCustomer}
                >
                  Create customer
                </button>
              </div>
            </>
          ) : (
            <button
              type="button"
              className="text-button"
              onClick={() => setCreateCustomer(true)}
            >
              Add a customer
            </button>
          )}
        </div>
      )}
            {kind === 'sale' && legacySale && (
        <div className="sale-picker">
          <div className="inline-head">
            <strong>Items on invoice</strong>
            <span>{selected.length} selected</span>
          </div>
          {current.map((row) => (
            <div className="chosen-item" key={row.id}>
              <ProductPhoto item={row} />
              <div>
                <strong>{row.name}</strong>
                <small>
                  {row.sku} · {row.purity}‰ · {grams(row.fine)} fine
                </small>
              </div>
              <strong>{INR(row.price)}</strong>
              <button
                type="button"
                className="icon-button"
                aria-label={'Remove ' + row.name}
                onClick={() =>
                  setSelected((v) => v.filter((id) => id !== row.id))
                }
              >
                <X size={16} />
              </button>
            </div>
          ))}
          <label className="search-control">
            <Search size={16} />
            <input
              aria-label="Search jewellery stock"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search SKU, name or barcode"
            />
          </label>
          <div className="sku-options">
            {options.map((row) => (
              <button
                type="button"
                key={row.id}
                onClick={() => {
                  setSelected((v) => [...v, str(row.id)])
                  setSearch('')
                }}
              >
                <span>{row.sku}</span>
                {row.name}
              </button>
            ))}
            {options.length === 0 && <small>No available matches.</small>}
          </div>
        </div>
      )}
      
      {kind === 'sale' && !legacySale && (
        <div className="sale-picker">
          <div className="inline-head">
            <strong>Items on invoice</strong>
            <span>{stockLines.length} selected</span>
          </div>

          {stockLines.map((line) => {
            const [m, p, w, ...c] = line.split('|')
            return (
              <div className="chosen-item" key={line}>
                <div>
                  <strong>{m} · {c.join('|')}</strong>
                  <small>{p}‰ · {w} g</small>
                </div>
                <button
                  type="button"
                  className="icon-button"
                  aria-label="Remove jewellery"
                  onClick={() => setStockLines(
                    prev => prev.filter(v => v !== line)
                  )}
                >
                  <X size={16} />
                </button>
              </div>
            )
          })}

          <div className="form-grid">
            <Field label="Metal">
              <Select
                value={saleMetal}
                onChange={e => {
                  setSaleMetal(e.target.value)
                  setSaleGroup('')
                }}
              >
                <option>Gold</option>
                <option>Silver</option>
              </Select>
            </Field>

            <Field label="Jewellery type">
              <Select
                value={saleGroup}
                onChange={e => setSaleGroup(e.target.value)}
              >
                <option value="">Select jewellery</option>
                {groups.filter(g => g.metal === saleMetal)
                  .map(g => (
                    <option key={g.key} value={g.key}>
                      {g.category} · {g.purity}‰ · {grams(g.gross)}
                    </option>
                  ))}
              </Select>
            </Field>

            <Field label="Weight to sell (g)">
              <input
                inputMode="decimal"
                value={saleWeight}
                placeholder="Enter weight"
                onChange={e => setSaleWeight(e.target.value)}
              />
            </Field>
          </div>

          <button
            type="button"
            className="button primary"
            onClick={() => {
              const group = groups.find(g => g.key === saleGroup)
              const w = Number(saleWeight)

              if (
                !group ||
                !/^\d{1,11}(\.\d{1,3})?$/.test(saleWeight) ||
                w <= 0 ||
                Math.round(w * 1000) > group.gross
              ) {
                setError('Select jewellery and enter available weight')
                return
              }

              const duplicate = stockLines.some(line => {
                const [m, p, , ...c] = line.split('|')
                return [m, p, c.join('|')].join('|') === group.key
              })

              if (duplicate) {
                setError('Remove the existing line and enter combined weight')
                return
              }

              if (stockLines.length >= 40) {
                setError('Maximum 40 invoice lines')
                return
              }

              setStockLines(prev => [
                ...prev,
                [group.metal, group.purity, saleWeight,
                  group.category].join('|')
              ])
              setSaleWeight('')
              setError('')
            }}
          >
            Add to invoice
          </button>
        </div>
      )}

      <div className="form-grid">
        {spec[kind]?.map(({ key, label, type, options, required }) => (
          <Field key={key} label={label}>
            
            
            {key === 'category' ? (
              <>
                <Select
                  value={customCategory ? '' : fields.category}
                  onChange={(e) => {
                    const value = e.target.value
                    setCustomCategory(value === '')
                    set('category', value)
                  }}
                >
                  {jewelleryTypes.map((v) => (
                    <option key={v} value={v}>{v}</option>
                  ))}
                  <option value="">
                    + Add new jewellery type
                  </option>
                </Select>

                {customCategory && (
                  <input
                    value={fields.category || ''}
                    maxLength={80}
                    required
                    placeholder="Enter new jewellery type"
                    onChange={(e) =>
                      set('category', e.target.value)
                    }
                    style={{ marginTop: 8 }}
                  />
                )}
              </>

            ) : options ? (

              <Select
                required={required}
                value={fields[key] || ''}
                onChange={(e) => set(key, e.target.value)}
              >
                <option value="">Select</option>
                {options.map(([v, l]) => (
                  <option key={v} value={v}>
                    {l}
                  </option>
                ))}
              </Select>
            ) : type === 'file' ? (
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={(e) => {
                  setPhoto(e.target.files?.[0])
                  photoUrl.current = ''
                }}
              />
            ) : (
              <input
                required={required}
                type={
                  type === 'date'
                    ? 'date'
                    : type === 'integer'
                      ? 'number'
                      : 'text'
                }
                inputMode={
                  type === 'money' || type === 'weight' ? 'decimal' : undefined
                }
                value={
  key === 'supply'
    ? supply
    : key === 'supplierState'
      ? supplierState
      : fields[key] || ''
                }
                placeholder={
                  key === 'rate' && kind === 'sale'
                    ? 'Reference ' + rate1000(data.dash.rate, 'gold').toFixed(2)
                    : key === 'gst'
                      ? data.settings.gst
                      : undefined
                }
                onChange={(e) => set(key, e.target.value)}
              />
            )}
          </Field>
        ))}
      </div>
      <Field
        label={numeric('waste') ? 'Approved wastage reason / notes' : 'Notes'}
      >
        <textarea
          value={fields.notes || ''}
          onChange={(e) => set('notes', e.target.value)}
          rows={2}
        />
      </Field>
      
      {['purchase', 'exchange', 'stock'].includes(kind) && (
        <div className="estimate">
          <span>
            Net <b>{grams(net * quantity)}</b>
          </span>

          <span>
            Fine <b>{grams(fine)}</b>
          </span>

          {kind === 'purchase' && (
            <>
              <span>
                Value before GST
                <b>{INR(purchaseBase, true)}</b>
              </span>

              {taxMode === 'gst' && (
                <>
                  <span>
                    CGST <b>{INR(cgst, true)}</b>
                  </span>
                  <span>
                    SGST <b>{INR(sgst, true)}</b>
                  </span>
                  <span>
                    IGST <b>{INR(igst, true)}</b>
                  </span>
                  <span>
                    Total GST
                    <b>{INR(purchaseTax, true)}</b>
                  </span>
                  <span>
                    Eligible input tax credit
                    <b>
                      {INR(
                        fields.itcEligible === 'yes'
                          ? purchaseTax
                          : 0,
                        true,
                      )}
                    </b>
                  </span>
                </>
              )}

              {taxMode === 'legacy' && (
                <span>
                  Input tax
                  <b>{INR(purchaseTax, true)}</b>
                </span>
              )}

              {taxMode === 'non-gst' && (
                <small>Non-GST purchase</small>
              )}
            </>
          )}

          <span>
            Estimated total
            <b>{INR(estimated, true)}</b>
          </span>
        </div>
      )}

      {kind === 'sale' && (
        <div className="estimate">
          <span>
            Value before GST
            <b>{INR(taxable, true)}</b>
          </span>

          {taxMode === 'gst' && (
            <>
              <span>
                CGST <b>{INR(cgst, true)}</b>
              </span>
              <span>
                SGST <b>{INR(sgst, true)}</b>
              </span>
              <span>
                IGST <b>{INR(igst, true)}</b>
              </span>
              <span>
                Total GST <b>{INR(saleTax, true)}</b>
              </span>
            </>
          )}

          {taxMode === 'non-gst' && (
            <small>Non-GST sale</small>
          )}

          <span>
            Estimated invoice
            <b>{INR(saleTotal, true)}</b>
          </span>

          <small>
            Exchange credit applies after invoice calculation.
          </small>
        </div>
      )}

      {error && (
        <div className="form-error" role="alert">
          {error}
        </div>
      )}
      <footer className="modal-actions">
        <button type="button" className="button subtle" onClick={cancel}>
          Cancel
        </button>
        <button
          type="button"
          className="button subtle"
          disabled={busy || !navigator.onLine}
          onClick={() => submit()}
        >
          Save draft
        </button>
        <button
          type="submit"
          className="button primary"
          disabled={busy || !navigator.onLine}
        >
          {busy
            ? 'Posting…'
            : kind === 'sale'
              ? 'Post sale & open invoice'
              : 'Post ' + entryTitle(kind).toLowerCase()}
        </button>
      </footer>
    </form>
  )
}
