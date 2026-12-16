
import { useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react'

  
import {
  Download,
  Grid2X2,
  List,
  Plus,
  Search,
  MessageCircle,
} from 'lucide-react'

import { activityColumns, stockSummary, summary } from './financial'
import {
  Badge,
  Empty,
  Field,
  Modal,
  ProductPhoto,
  Select,
  Table,
  type Column,
} from './components'
import {
  api,
  csv,
  date,
  day,
  FIELD_CATEGORIES,
  grams,
  INR,
  num,
  str,
  title,
  type Row,
  type Snapshot,
} from './data'
import type { EntryState } from './EntryForm'

const money = (label: string, key: string): Column => [
  label,
  key,
  (v) => INR(v, true),
]
const weight = (label: string, key: string): Column => [label, key, grams]
const formattedDate = (label: string, key: string): Column => [label, key, date]
const status: Column = ['Status', 'status', (v) => <Badge value={v} />]
const KIND: Column = ['Type', 'type', title]
const inventoryCols: Column[] = [
  ['SKU', 'sku'],
  ['Jewellery', 'name'],
  ['Category', 'category'],
  ['Metal', 'metal'],
  ['Purity', 'purity', (v) => v + '‰'],
  weight('Gross', 'gross'),
  weight('Fine', 'fine'),
  money('Cost', 'cost'),
  money('Suggested price', 'price'),
  status,
]
const lotCols: Column[] = [
  ['Metal', 'metal'],
  ['Purity', 'purity', (v) => v + '‰'],
  ['Grade', 'grade', title],
  weight('Fine weight', 'fine'),
  money('Acquisition cost', 'cost'),
]
const partyCols: Column[] = [
  ['Party', 'name'],
  KIND,
  ['Mobile', 'phone'],
  money('Opening INR', 'opening'),
  money('Closing INR', 'money'),
  weight('Gold balance', 'gold'),
  weight('Silver balance', 'silver'),
]
const jobCols: Column[] = [
  ['Job', 'name'],
  ['Karigar', 'karigar'],
  ['Metal', 'metal'],
  weight('Fine outstanding', 'fine'),
  money('WIP cost', 'cost'),
  formattedDate('Expected', 'expected'),
  status,
]
const orderCols: Column[] = [
  ['Order', 'name'],
  ['Customer', 'customer'],
  ['Metal', 'metal'],
  weight('Estimated weight', 'weight'),
  money('Open cash advance', 'credit'),
  weight('Open metal advance', 'advance_fine'),
  [
    'Delivery',
    'expected',
    (v, r) => (
      <>
        {date(v)}
        {str(v) < day() &&
          !['Delivered', 'Cancelled'].includes(str(r.status)) && (
            <span className="overdue">Overdue</span>
          )}
      </>
    ),
  ],
  status,
]
const ledgerCols: Column[] = [
  formattedDate('Date', 'date'),
  ['Reference', 'reference'],
  ['Details', 'description'],
  ['Account', 'account', title],
  money('Movement', 'amount'),
  money('Running balance', 'balance'),
]
const metalCols: Column[] = [
  formattedDate('Date', 'date'),
  ['Reference', 'reference'],
  ['Metal', 'metal'],
  ['Account', 'account', title],
  ['Party', 'party'],
  weight('Fine movement', 'fine'),
]
const auditCols: Column[] = [
  formattedDate('Date', 'created_at'),
  ['Action', 'action'],
  ['Reference', 'entity'],
]
const partiesPage: Record<string, string> = {
  Customers: 'customer',
  Suppliers: 'supplier',
  Karigars: 'karigar',
}
const saveText = (form: FormEvent<HTMLFormElement>) =>
  Object.fromEntries(new FormData(form.currentTarget)) as Record<string, string>
export function PageTitle({
  title: heading,
  caption,
  children,
}: {
  title: string
  caption?: string
  children?: ReactNode
}) {
  return (
    <div className="page-title">
      <div>
        <h1>{heading}</h1>
        {caption && <p>{caption}</p>}
      </div>
      <div>{children}</div>
    </div>
  )
}
function GridStats({ items }: { items: [string, ReactNode][] }) {
  return (
    <div className="grid-stats">
      {items.map(([label, value]) => (
        <div className="card" key={label}>
          <span>{label}</span>
          <strong>{value}</strong>
        </div>
      ))}
    </div>
  )
}
function FormSave({
  submit,
  label = 'Save changes',
  children,
}: {
  submit: (values: Record<string, string>) => Promise<void>
  label?: string
  children: ReactNode
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  return (
    <form
      className="action-form"
      onSubmit={async (e) => {
        e.preventDefault()
        const values = saveText(e)
        setError('')
        setBusy(true)
        try {
          await submit(values)
        } catch (err) {
          setError((err as Error).message)
        } finally {
          setBusy(false)
        }
      }}
    >
      {children}
      {error && (
        <p className="form-error" role="alert">
          {error}
        </p>
      )}
      <footer className="modal-actions">
        <button className="button primary" disabled={busy}>
          {busy ? 'Saving…' : label}
        </button>
      </footer>
    </form>
  )
}
function textInput(
  label: string,
  name: string,
  value = '',
  type = 'text',
  required = false,
) {
  return (
    <Field key={name} label={label}>
      <input name={name} defaultValue={value} type={type} required={required} />
    </Field>
  )
}
function searchMatches(row: Row, q: string) {
  return Object.values(row).some((value) =>
    str(value).toLowerCase().includes(q.toLowerCase().trim()),
  )
}
const reportOptions: Record<string, string[]> = {
  'Sales report': [
    'Sales register',
    'Daily sales',
    'Monthly sales',
    'Customer orders',
  ],
  'Purchase report': ['Purchase register', 'Old metal acquisitions'],
  'Inventory report': [
    'Individual jewellery stock',
    'Purity-wise inventory',
    'Gold stock',
    'Silver stock',
    'Inventory valuation',
    'Metal movement',
  ],
  
  'GST report': [
    'GST summary',
    'Tax classification summary',
    'GST sales register',
    'GST purchase register',
    'Non-GST sales register',
    'Non-GST purchase register',
    'Historical tax records',
    'Tax journals',
  ],

  'Karigar report': ['Karigar outstanding', 'Manufacturing jobs'],
  'Financial reports': [
    'Trial balance',
        'Receipt register',
    'Payment register',
    'Expense report',
    'Cash book',
    'Bank book',
    'Customer outstanding',
    'Supplier outstanding',
    'Audit history',
  ],
}
interface Props {
  initialSearch: string
  page: string
  data: Snapshot
  open: (entry: EntryState) => void
  detail: (id: string) => void
  refresh: () => Promise<void>
  notice: (message: string) => void
  demo: boolean
  from: string
  to: string
}
export default function Pages({
  initialSearch,
  page,
  data,
  open,
  detail,
  refresh,
  notice,
  demo,
  from,
  to,
}: Props) {
  const [q, setQ] = useState(initialSearch),
    [layout, setLayout] = useState('Table'),
    [category, setCategory] = useState(''),
    [purity, setPurity] = useState(''),
    [filterStatus, setFilterStatus] = useState(''),
    [sort, setSort] = useState('Newest'),
    [pageNo, setPageNo] = useState(0)
    const [exportBusy, setExportBusy] =
    useState(false)
  const [report, setReport] = useState(
    reportOptions[page]?.[0] || '',
  )

  const taxRegister =
    page === 'GST report' &&
    [
      'GST sales register',
      'GST purchase register',
      'Non-GST sales register',
      'Non-GST purchase register',
      'Historical tax records',
    ].includes(report)

  const [taxResult, setTaxResult] = useState<{
    query: string
    snapshot: Snapshot
    rows: Row[]
    totalCount: number
    error?: string
  }>()

  
  const registerMap: Record<string, string> = {
    'Transaction history': 'history',
    'Daily summary': 'daily',
    'Sales register': 'sales',
    'Purchase register': 'purchases',
    'Receipt register': 'receipts',
    'Payment register': 'payments',
    'Old metal acquisitions': 'exchange',
    'Expense report': 'expenses',
    'Cash book': 'cash',
    'Bank book': 'bank',
    'Tax journals': 'tax',
    'Metal ledger': 'metal',
    'Metal movement': 'metal',
    'Audit history': 'audit',
    'Daily sales': 'daily-sales',
    'Monthly sales': 'monthly-sales',
  }

  const registerKind =
    registerMap[report || page] || ''

  const paginated =
    taxRegister || Boolean(registerKind)

  const taxQuery = taxRegister
    ? 'gst-report?' +
      new URLSearchParams({
        from,
        to,
        limit: '25',
        offset: String(pageNo * 25),
        search: q.trim(),

        taxMode:
          report === 'Historical tax records'
            ? 'Historical'
            : report.startsWith('Non-GST')
              ? 'Non-GST'
              : 'GST',

        ...(report === 'Historical tax records'
          ? {}
          : {
              type: report.includes('purchase')
                ? 'purchase'
                : 'sale',
            }),
      }).toString()

    : registerKind
      ? 'accounting-register?' +
        new URLSearchParams({
          kind: registerKind,
          from,
          to,
          limit: '25',
          offset: String(pageNo * 25),
          search: q.trim(),

          ...(registerKind === 'history' &&
          filterStatus
            ? { type: filterStatus }
            : {}),
        }).toString()
      : ''

  const taxCurrent =
    paginated &&
    taxResult &&
    taxResult.query === taxQuery &&
    taxResult.snapshot === data
      ? taxResult
      : undefined

  useEffect(() => {
    if (!taxQuery) return

    let active = true

    const timer = setTimeout(() => {
      void api<{
        rows: Row[]
        totalCount: number
      }>(taxQuery)
        .then((result) => {
          if (!active) return

          const lastPage = Math.max(
            0,
            Math.ceil(
              result.totalCount / 25,
            ) - 1,
          )

          if (pageNo > lastPage) {
            setPageNo(lastPage)
            return
          }

          setTaxResult({
            query: taxQuery,
            snapshot: data,
            rows: result.rows,
            totalCount: result.totalCount,
          })
        })
        .catch((error: unknown) => {
          if (!active) return

          setTaxResult({
            query: taxQuery,
            snapshot: data,
            rows: [],
            totalCount: 0,
            error:
              error instanceof Error
                ? error.message
                : String(error),
          })
        })
    }, 250)

    return () => {
      active = false
      clearTimeout(timer)
    }
  }, [taxQuery, data, pageNo])


  const [form, setForm] = useState<{ kind: string; row?: Row }>()
  const [logo, setLogo] = useState<File>()
  const [draft, setDraft] = useState<Row>()
  const [statement, setStatement] = useState<Row[]>([])
    const [statementReady, setStatementReady] =
    useState('')
  const [statementError, setStatementError] = useState('')
  const [confirm, setConfirm] = useState<{ id: string; kind: string }>()
  const [confirmError, setConfirmError] = useState('')
  const [confirmBusy, setConfirmBusy] = useState(false)
  const [actionError, setActionError] = useState('')
  const [actionBusy, setActionBusy] = useState(false)
  const s = summary(data),
    stock = stockSummary(data)
  const inventory = [
    'All jewellery',
    'Gold inventory',
    'Silver inventory',
  ].includes(page)
  const partyPage =
    Boolean(partiesPage[page]) ||
    ['Party ledger', 'Receivables', 'Payables'].includes(page)
  const book = page === 'Cash book' || page === 'Bank book'
  const currentInventory = data.items.filter(
    (r) =>
      (page !== 'Gold inventory' || r.metal === 'Gold') &&
      (page !== 'Silver inventory' || r.metal === 'Silver'),
  )
  const itemRows = useMemo(
    () =>
      currentInventory
        .filter(
          (row) =>
            searchMatches(row, q) &&
            (!category || row.category === category) &&
            (!purity || str(row.purity) === purity) &&
            (!filterStatus || row.status === filterStatus),
        )
        .sort((a, b) =>
          sort === 'Name'
            ? str(a.name).localeCompare(str(b.name))
            : sort === 'Highest cost'
              ? num(b.cost) - num(a.cost)
              : 0,
        ),
    [currentInventory, q, category, purity, filterStatus, sort],
  )
  
  const stockGroupKey = (r: Row) =>
    JSON.stringify([
      r.metal,
      r.category,
      r.purity,
      r.status,
    ])

  const stockGroups = new Map<string, Row>()

  for (const row of itemRows) {
    const key = stockGroupKey(row)

    const group = stockGroups.get(key) || {
      id: key,
      name: row.category,
      category: row.category,
      metal: row.metal,
      purity: row.purity,
      status: row.status,
      gross: 0,
      fine: 0,
      cost: 0,
      price: 0,
    }

    group.gross = num(group.gross) + num(row.gross)
    group.fine = num(group.fine) + num(row.fine)
    group.cost = num(group.cost) + num(row.cost)
    group.price = num(group.price) + num(row.price)

    stockGroups.set(key, group)
  }

  const groupedInventory = [...stockGroups.values()]

  const getParty = async (row: Row) => {
    setStatement([])
    setStatementReady('')
    setStatementError('')
    setForm({ kind: 'statement', row })

    try {
      const rows = await api<Row[]>(
        'party-history?id=' +
          row.id +
          '&from=' +
          from +
          '&to=' +
          to,
      )

      setStatement(rows)
      setStatementReady(str(row.id))
    } catch (e) {
      setStatementError((e as Error).message)
    }
  }

  async function shareLedger(p: Row) {
    if (
      statementReady !== str(p.id) ||
      statementError
    ) {
      notice('Please load the ledger first.')
      return
    }

    let phone = str(p.phone)
      .replace(/\D/g, '')

    if (
      phone.length === 11 &&
      phone.startsWith('0')
    ) {
      phone = phone.slice(1)
    }

    if (phone.length === 10) {
      phone = '91' + phone
    }

    if (!/^[1-9]\d{7,14}$/.test(phone)) {
      notice('Please save a valid mobile number.')
      return
    }

    const business = str(
      data.settings.name || "Soni Jewel's",
    )

    const rows = statement.map((r) => ({
      Date: date(r.date),
      Reference: str(r.reference),
      Particulars: str(r.description),
      'INR movement':
        num(r.money) / 100,
      'Gold movement (g)':
        num(r.gold) / 1000,
      'Silver movement (g)':
        num(r.silver) / 1000,
    }))

    const headers = [
      'Date',
      'Reference',
      'Particulars',
      'INR movement',
      'Gold movement (g)',
      'Silver movement (g)',
    ] as const

    const escapeCell = (value: unknown) => {
      let text = str(value)

      if (
        /^[=+@\t\r]/.test(text) ||
        /^-(?!\d+(\.\d+)?$)/.test(text)
      ) {
        text = "'" + text
      }

      return '"' +
        text.replaceAll('"', '""') +
        '"'
    }

    const body = [
      headers.map(escapeCell).join(','),
      ...rows.map((r) =>
        headers
          .map((key) =>
            escapeCell(r[key]),
          )
          .join(','),
      ),
    ].join('\r\n')

    const filename =
      (demo ? 'DEMO-' : '') +
      str(p.name)
        .replace(/[^a-zA-Z0-9_-]/g, '_') +
      '-Ledger-' +
      from +
      '-to-' +
      to +
      '.csv'

    const file = new File(
      ['\uFEFF', body],
      filename,
      { type: 'text/csv' },
    )

    const message = [
      ...(demo ? ['DEMO DOCUMENT'] : []),
      '*' + business + '*',
      '*Party Ledger Statement*',
      '',
      'Dear ' + str(p.name) + ',',
      'Period: ' +
        date(from) +
        ' to ' +
        date(to),
      '',
      'Please find your ledger statement attached.',
      '',
      'Thank you.',
    ].join('\n')

    if (
      navigator.share &&
      navigator.canShare?.({
        files: [file],
      })
    ) {
      try {
        await navigator.share({
          files: [file],
          title: 'Party Ledger',
          text: message,
        })

        return
      } catch (e) {
        if (
          (e as Error).name ===
          'AbortError'
        ) {
          return
        }
      }
    }

    const url = URL.createObjectURL(file)
    const link = document.createElement('a')

    link.href = url
    link.download = filename
    link.click()

    setTimeout(
      () => URL.revokeObjectURL(url),
      1000,
    )

    window.open(
      'https://wa.me/' +
        phone +
        '?text=' +
        encodeURIComponent(message),
      '_blank',
      'noopener,noreferrer',
    )

    notice(
      'Ledger downloaded. Attach the CSV in WhatsApp.',
    )
  }


  const managed = async (fn: () => Promise<unknown>, message: string) => {
    setActionError('')
    setActionBusy(true)
    try {
      await fn()
      await refresh()
      notice(message)
    } catch (e) {
      setActionError((e as Error).message)
    } finally {
      setActionBusy(false)
    }
  }
  const itemDetails = (row: Row) => setForm({ kind: 'item', row })
  const activeHistory = data.history.filter((r) => r.status === 'Posted')
  let rows: Row[] = [],
    columns: Column[] = [],
    action: ((row: Row) => void) | undefined
  let caption = ''
  const filteredBook = (which: string) =>
    data.books.filter((r) =>
      which === 'Cash book'
        ? r.account === 'cash'
        : ['bank', 'upi', 'card'].includes(str(r.account)),
    )
  const acquisition = data.items.filter((r) =>
    [
      'Available',
      'Reserved',
      'Under repair',
      'With karigar',
      'Returned',
    ].includes(str(r.status)),
  )
  const txn = (types: string[]) => {
    rows = data.history.filter((r) => types.includes(str(r.type)))
    columns = activityColumns
    action = (r) => detail(str(r.id))
  }
  const financial = () => {
    const revenue = s.revenue,
      margin = (n: number) =>
        revenue ? ((n * 100) / revenue).toFixed(2) + '%' : '—'
    return (
      <>
        <GridStats
          items={[
            ['Net sales', INR(revenue, true)],
            ['Gross profit', INR(s.gross, true)],
            ['Net profit', INR(s.net, true)],
            ['Gross margin', margin(s.gross)],
            ['Net margin', margin(s.net)],
            [
              'Unrealised metal value difference',
              data.dash.rate ? INR(stock.market - stock.cost, true) : '—',
            ],
          ]}
        />
        <section className="card sheet">
          <Table
            rows={[
              { name: 'Net sales excluding GST', amount: revenue },
              { name: 'Cost of goods sold', amount: s.cogs },
              { name: 'Gross profit', amount: s.gross },
              { name: 'Other income', amount: s.other },
              { name: 'Operating costs and adjustments', amount: s.expenses },
              { name: 'Net profit', amount: s.net },
            ]}
            columns={[['Account', 'name'], money('Amount', 'amount')]}
          />
        </section>
      </>
    )
  }
  if (page === 'Transaction history') {
    rows = [...data.drafts, ...data.history]
    columns = activityColumns
    action = (r) => (r.status === 'Draft' ? setDraft(r) : detail(str(r.id)))
    caption = 'Posted entries, source documents and reversals'
  } else if (page === 'Daily summary') {
    columns = activityColumns
    action = (r) => detail(str(r.id))
    rows = data.history.filter((r) => r.date === data.dash.today)
    caption = 'Activity for the current business day'
  } else if (page === 'Raw metal stock' || page === 'Stock valuation') {
    rows = data.lots
    columns = lotCols
    caption = 'Physical stock at weighted-average acquisition cost'
  } else if (partyPage) {
    rows = data.parties.filter((r) =>
      partiesPage[page]
        ? r.type === partiesPage[page]
        : page === 'Receivables'
          ? num(r.money_receivable) > 0
          : page === 'Payables'
            ? num(r.money_payable) > 0
            : true,
    )
    columns = partyCols
    action = getParty
    caption = 'Positive balances are receivable. Negative balances are payable.'
  } else if (page === 'Manufacturing jobs') {
    rows = data.jobs
    
    columns = [
      ['Karigar', 'karigar'],
      ['Metal', 'metal'],
      formattedDate('Date recorded', 'created_at'),
      weight('Pending fine weight', 'fine'),
      status,
    ]

    action = (r) => setForm({ kind: 'job', row: r })
    caption = 'Metal issued, work in progress and outstanding reconciliation'
  } else if (page === 'Customer orders') {
    rows = data.orders
    columns = orderCols
    action = (r) => setForm({ kind: 'order', row: r })
    caption = 'Bespoke requests, advances and delivery schedule'
  } else if (book) {
    rows = filteredBook(page)
    columns = ledgerCols
    action = (r) => detail(str(r.id))
    caption = 'Signed movements and running balances by account'
  } else if (page === 'Metal ledger') {
    rows = data.metalbook
    columns = metalCols
    caption = 'Balanced fine-weight movements independent of INR'
  } else if (page === 'Metal rates') {
    rows = data.rates
    columns = [
      formattedDate('Effective date', 'effective_at'),
      [
        'Effective time (IST)',
        'effective_at',
        (v) =>
          new Date(str(v)).toLocaleTimeString('en-IN', {
            timeZone: 'Asia/Kolkata',
          }),
      ],
      money('Gold per 10 g', 'gold'),
      ['Gold reference (‰)', 'gold_basis'],
      money('Silver per kg', 'silver'),
      ['Silver reference (‰)', 'silver_basis'],
    ]
    caption = demo
      ? 'Illustrative demonstration rates, entered manually'
      : 'Owner-entered reference rates and history'
  } else if (page === 'Audit history') {
    rows = data.audit
    columns = auditCols
    caption = 'Posting, configuration, reversal and backup activity'
  } else if (page === 'Backup and restore') {
    rows = data.backups
    columns = [
      formattedDate('Created', 'created_at'),
      ['Backup ID', 'id'],
      ['Bytes', 'bytes'],
      [
        'Download',
        'id',
        (v) => (
          <a className="text-button" href={'/api/backups/' + v}>
            Download
          </a>
        ),
      ],
    ]
    action = (r) => {
      setConfirmError('')
      setConfirm({ id: str(r.id), kind: 'restore' })
    }
    caption = 'Versioned snapshots with integrity checks'
  } else if (reportOptions[page]) {
    caption = 'Reports from posted journals and physical stock'
    switch (report) {
      case 'Sales register':
        txn(['sale', 'reversal'])
        rows = rows.filter(
          (r) =>
            r.type === 'sale' ||
            str(r.description).startsWith('Reversal of SALE'),
        )
        break
      case 'Daily sales':
      case 'Monthly sales': {
        const groups = new Map<string, Row>()
        for (const row of data.history.filter(
          (r) =>
            r.type === 'sale' ||
            str(r.description).startsWith('Reversal of SALE'),
        )) {
          const key = str(row.date).slice(0, report === 'Daily sales' ? 10 : 7),
            value = groups.get(key) || { period: key, count: 0, amount: 0 }
          value.amount = num(value.amount) + num(row.amount)
          value.count = num(value.count) + (row.type === 'reversal' ? -1 : 1)
          groups.set(key, value)
        }
        rows = [...groups.values()]
        columns = [
          ['Period', 'period', (v) => (str(v).length === 10 ? date(v) : v)],
          ['Net invoices', 'count'],
          money('Net billed', 'amount'),
        ]
        break
      }
      case 'Purchase register':
        txn(['purchase', 'reversal'])
        rows = rows.filter(
          (r) =>
            r.type === 'purchase' ||
            str(r.description).startsWith('Reversal of PURC'),
        )
        break
      case 'Old metal acquisitions':
        txn(['exchange'])
        break
      case 'Customer orders':
        rows = data.orders
        columns = orderCols
        break
      case 'Individual jewellery stock':
        rows = acquisition
        columns = inventoryCols
        action = itemDetails
        break
      case 'Gold stock':
      case 'Silver stock':
        rows = acquisition.filter((r) => r.metal === report.split(' ')[0])
        columns = inventoryCols
        action = itemDetails
        break
      case 'Inventory valuation':
      case 'Purity-wise inventory': {
        const totals = new Map<string, Row>()
        for (const row of [...acquisition, ...data.lots]) {
          const key = row.metal + '-' + row.purity,
            value = totals.get(key) || {
              metal: row.metal,
              purity: row.purity,
              fine: 0,
              cost: 0,
            }
          value.fine = num(value.fine) + num(row.fine)
          value.cost = num(value.cost) + num(row.cost)
          totals.set(key, value)
        }
        rows = [...totals.values()]
        columns = lotCols.filter((c) => c[1] !== 'grade')
        break
      }
      case 'Metal movement':
        rows = data.metalbook
        columns = metalCols
        break
      
      case 'GST summary': {
        const output = -data.accounts
          .filter((r) =>
            ['cgst', 'sgst', 'igst']
              .includes(str(r.code)),
          )
          .reduce(
            (sum, r) => sum + num(r.amount),
            0,
          )

        const input = num(
          data.accounts.find(
            (r) => r.code === 'gstinput',
          )?.amount,
        )

        rows = data.accounts
          .filter((r) =>
            ['cgst', 'sgst', 'igst', 'gstinput']
              .includes(str(r.code)),
          )
          .map((r) => ({
            ...r,
            shown:
              r.code === 'gstinput'
                ? r.amount
                : -num(r.amount),
          }))

        rows.push(
          {
            label: 'Total output GST',
            shown: output,
          },
          {
            label: 'Output less recorded ITC',
            shown: output - input,
          },
        )

        columns = [
          ['Tax account', 'label'],
          money('Period tax', 'shown'),
        ]

        caption =
          'Accounting GST position for the selected period'

        break
      }

      case 'Tax classification summary':
        rows = data.taxReport?.totals || []

        columns = [
          ['Transaction', 'type', title],
          ['Tax treatment', 'tax_mode'],
          ['Entries', 'entry_count'],
          ['Net entries', 'net_count'],
          money('Value before tax', 'taxable'),
          money('CGST', 'cgst'),
          money('SGST', 'sgst'),
          money('IGST', 'igst'),
          money('Total tax', 'total_tax'),
          money('Recorded ITC', 'input_tax'),
          money('Total billed', 'amount'),
          ['Incomplete records', 'incomplete'],
        ]

        caption =
          'Net period totals, including reversals'

        break

      case 'GST sales register':
      case 'GST purchase register':
      case 'Non-GST sales register':
      case 'Non-GST purchase register':
      case 'Historical tax records': {
              rows = taxCurrent?.rows || []
        

        const taxMoney = (
          label: string,
          key: string,
        ): Column => [
          label,
          key,
          (v) =>
            v == null
              ? '—'
              : INR(v, true),
        ]

        columns = [
          formattedDate('Date', 'date'),
          ['Reference', 'reference'],
          ['Party', 'party'],
          ['Transaction', 'type', title],
          ['Tax treatment', 'tax_mode'],
          [
            'GST rate',
            'gst_rate_bps',
            (v) =>
              v == null
                ? '—'
                : num(v) / 100 + '%',
          ],
          ['Place of supply', 'supply'],
          ['Supplier state', 'supplier_state'],
          ['Supplier invoice', 'supplier_invoice'],
          taxMoney('Value before tax', 'taxable'),
          taxMoney('CGST', 'cgst'),
          taxMoney('SGST', 'sgst'),
          taxMoney('IGST', 'igst'),
          taxMoney('Total tax', 'total_tax'),
          taxMoney('Recorded ITC', 'input_tax'),
          money('Invoice amount', 'amount'),
          ['Tax reason', 'tax_reason'],
          status,
        ]

        action = (r) => detail(str(r.id))

        caption =
          'Tax records with original classification and reversals'

        break
      }

      case 'Tax journals':
        rows = data.books.filter((r) =>
          ['cgst', 'sgst', 'igst', 'gstinput'].includes(str(r.account)),
        )
        columns = ledgerCols
        action = (r) => detail(str(r.id))
        break
      case 'Karigar outstanding':
        rows = data.parties.filter((r) => r.type === 'karigar')
        columns = partyCols
        action = getParty
        break
      case 'Manufacturing jobs':
        rows = data.jobs
        columns = jobCols
        break
      case 'Trial balance':
        rows = data.accounts.map((r) => ({
          ...r,
          debit: Math.max(num(r.closing), 0),
          credit: Math.max(-num(r.closing), 0),
        }))
        columns = [
          ['Account', 'label'],
          money('Opening', 'opening'),
          money('Period movement', 'amount'),
          money('Closing debit', 'debit'),
          money('Closing credit', 'credit'),
        ]
        break
            case 'Receipt register':
        txn(['receipt'])
        break

      case 'Payment register':
        txn(['payment'])
        break

      case 'Expense report':
        txn(['expense'])
        break
      case 'Cash book':
      case 'Bank book':
        rows = filteredBook(report)
        columns = ledgerCols
        break
      case 'Customer outstanding':
        rows = data.parties.filter(
          (r) => r.type === 'customer' && num(r.money_receivable) > 0,
        )
        columns = partyCols
        break
      case 'Supplier outstanding':
        rows = data.parties.filter(
          (r) => r.type === 'supplier' && num(r.money_payable) > 0,
        )
        columns = partyCols
        break
      case 'Audit history':
        rows = data.audit
        columns = auditCols
        break
    }
  }
  
  
  const filtered = paginated
    ? taxCurrent?.rows || []
    : rows.filter(
        (r) =>
          searchMatches(r, q) &&
          (!filterStatus ||
            r.type === filterStatus),
      )

  const rowLimit =
    inventory && layout === 'Gallery'
      ? 12
      : 25

  
  const showing = paginated
    ? filtered
    : (inventory ? groupedInventory : filtered).slice(
        pageNo * rowLimit,
        (pageNo + 1) * rowLimit,
      )

  const total = paginated
    ? taxCurrent?.totalCount ?? 0
    : inventory
      ? groupedInventory.length
      : filtered.length


  
  const exportRows = async () => {
    if (exportBusy) return

    setExportBusy(true)

    try {
      let records =
        inventory ? itemRows : filtered

      if (paginated) {
        records = []

        let offset = 0
        let expected: number | undefined

        const [endpoint, query] =
          taxQuery.split('?')

        const params =
          new URLSearchParams(query)

        params.set('limit', '500')

        while (true) {
          params.set(
            'offset',
            String(offset),
          )

          const result = await api<{
            rows: Row[]
            totalCount: number
          }>(
            endpoint +
              '?' +
              params.toString(),
          )

          if (expected === undefined) {
            expected = result.totalCount
          }

          if (
            expected !== result.totalCount
          ) {
            throw new Error(
              'Records changed during export. Please retry.',
            )
          }

          records.push(...result.rows)

          offset += result.rows.length

          if (offset >= expected) break

          if (!result.rows.length) {
            throw new Error(
              'Incomplete export. Please retry.',
            )
          }
        }
      }

      if (!records.length) {
        notice('No records to export.')
        return
      }

      const selectedColumns =
        inventory ? inventoryCols : columns

      const fields:
        import('./data').CsvColumn[] = []

      const moneyKeys = [
        'amount',
        'balance',
        'money',
        'opening',
        'closing',
        'cost',
        'price',
        'credit',
        'debit',
        'shown',
        'taxable',
        'cgst',
        'sgst',
        'igst',
        'total_tax',
        'input_tax',
      ]

      const weightKeys = [
        'gross',
        'fine',
        'weight',
        'advance_fine',
      ]

      for (const [label, key] of
        selectedColumns) {
        if (
          fields.some(
            (field) => field.key === key,
          ) ||
          label === 'Download'
        ) {
          continue
        }

        if (
          key === 'gold' ||
          key === 'silver'
        ) {
          const rates =
            page === 'Metal rates'

          fields.push({
            key,
            label:
              label +
              (rates ? ' (INR)' : ' (g)'),
            unit:
              rates ? 'inr' : 'grams',
          })
        } else if (
          moneyKeys.includes(key)
        ) {
          fields.push({
            key,
            label: label + ' (INR)',
            unit: 'inr',
          })
        } else if (
          weightKeys.includes(key)
        ) {
          fields.push({
            key,
            label: label + ' (g)',
            unit: 'grams',
          })
        } else if (
          ['date', 'expected', 'created_at']
            .includes(key) ||
          (key === 'period' &&
            registerKind === 'daily-sales')
        ) {
          fields.push({
            key,
            label,
            unit: 'date',
          })
        } else if (
          key === 'gst_rate_bps'
        ) {
          records = records.map((r) => ({
            ...r,
            gst_rate_percent:
              r.gst_rate_bps == null
                ? null
                : num(r.gst_rate_bps) / 100,
          }))

          fields.push({
            key: 'gst_rate_percent',
            label: 'GST Rate (%)',
          })
        } else {
          fields.push({ key, label })
        }
      }

      if (
        records.some(
          (r) => r.reference != null,
        ) &&
        !fields.some(
          (f) => f.key === 'reference',
        )
      ) {
        fields.unshift({
          key: 'reference',
          label: 'Reference',
        })
      }

      csv(
        (report || page) +
          '-' + from +
          '-to-' + to,
        records,
        fields.length
          ? fields
          : undefined,
      )

      notice(
        records.length +
          ' records exported successfully.',
      )
    } catch (e) {
      notice((e as Error).message)
    } finally {
      setExportBusy(false)
    }
  }



  const toolbar = (
    <div className="list-toolbar">
      <label className="search-control">
        <Search size={17} />
        <input
          aria-label="Search records"
          placeholder={
            inventory ? 'Search jewellery type' : 'Search records'
          }
          value={q}
          onChange={(e) => {
            setQ(e.target.value)
            setPageNo(0)
          }}
        />
      </label>
      <div className="list-filters">
        {inventory && (
          <>
            <Select
              aria-label="Category"
              value={category}
              onChange={(e) => {
                setCategory(e.target.value)
                setPageNo(0)
              }}
            >
              <option value="">All categories</option>
              
              {[...new Set([
                ...FIELD_CATEGORIES,
                'Tops',
                ...currentInventory.map(r => str(r.category))
              ])].filter(Boolean).sort().map((c) => (

                <option key={c}>{c}</option>
              ))}
            </Select>
            <Select
              aria-label="Purity"
              value={purity}
              onChange={(e) => {
                setPurity(e.target.value)
                setPageNo(0)
              }}
            >
              <option value="">All purities</option>
              {[...new Set(currentInventory.map((r) => str(r.purity)))]
                .sort()
                .map((p) => (
                  <option key={p} value={p}>
                    {p}‰
                  </option>
                ))}
            </Select>
            <Select
              aria-label="Stock status"
              value={filterStatus}
              onChange={(e) => {
                setFilterStatus(e.target.value)
                setPageNo(0)
              }}
            >
              <option value="">All statuses</option>
              {[...new Set(currentInventory.map((r) => str(r.status)))].map(
                (c) => (
                  <option key={c}>{c}</option>
                ),
              )}
            </Select>
            <Select
              aria-label="Sort items"
              value={sort}
              onChange={(e) => {
                setSort(e.target.value)
                setPageNo(0)
              }}
            >
              {['Newest', 'Name', 'Highest cost'].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </Select>
            <div className="segmented">
              <button
                title="Gallery"
                aria-label="Gallery"
                aria-pressed={layout === 'Gallery'}
                onClick={() => {
                  setLayout('Gallery')
                  setPageNo(0)
                }}
              >
                <Grid2X2 size={17} />
              </button>
              <button
                title="Table"
                aria-label="Table"
                aria-pressed={layout === 'Table'}
                onClick={() => {
                  setLayout('Table')
                  setPageNo(0)
                }}
              >
                <List size={17} />
              </button>
            </div>
          </>
        )}
        {page === 'Transaction history' && (
          <Select
            aria-label="Transaction type"
            value={filterStatus}
            onChange={(e) => {
              setFilterStatus(e.target.value)
              setPageNo(0)
            }}
          >
            <option value="">All types</option>
            
            {[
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
              'reversal',
            ].map((c) => (

              <option key={c} value={c}>
                {title(c)}
              </option>
            ))}
          </Select>
        )}
        {reportOptions[page] && (
          <Select
            aria-label="Report"
            value={report}
            onChange={(e) => {
              setReport(e.target.value)
              setPageNo(0)
            }}
          >
            {reportOptions[page].map((r) => (
              <option key={r}>{r}</option>
            ))}
          </Select>
        )}
        
        <button
          className="button subtle"
          onClick={() => void exportRows()}
          disabled={!total || exportBusy}
        >
          <Download size={16} />
          {exportBusy
            ? 'Exporting...'
            : 'Export CSV'}
        </button>

      </div>
    </div>
  )
  const create = (label: string, fn: () => void) => (
    <button className="button primary" onClick={fn}>
      <Plus size={17} />
      {label}
    </button>
  )
  const mainAction = inventory ? (
    create('Add jewellery', () =>
      open({
        kind: 'stock',
        fields:
          page === 'Silver inventory'
            ? { metal: 'Silver', purity: '925' }
            : undefined,
      }),
    )
  ) : partiesPage[page] ? (
    create('Add ' + partiesPage[page], () => setForm({ kind: 'party' }))
  ) : page === 'Metal rates' ? (
    create('Set rates', () => setForm({ kind: 'rates' }))
  ) : page === 'Customer orders' ? (
    create('New order', () => open({ kind: 'order' }))
  ) : page === 'Manufacturing jobs' ? (
    
    <div className="button-row">
      {create('Give metal', () =>
        open({ kind: 'job-issue' })
      )}
      {create('Receive metal', () =>
        open({ kind: 'job-receive' })
      )}
    </div>

  ) : page === 'Backup and restore' ? (
    <button
      className="button primary"
      disabled={actionBusy}
      onClick={() => managed(() => api('backups', {}), 'Backup created')}
    >
      <Plus size={16} /> Create backup
    </button>
  ) : page === 'Raw metal stock' ? (
    create('Purchase metal', () =>
      open({ kind: 'purchase', fields: { mode: 'raw', purity: '999' } }),
    )
  ) : null
  const p = form?.row
  return (
    <>
      <PageTitle
        title={page}
        caption={
          inventory
            ? 'Manage jewellery stock by metal, type and weight'
            : caption
        }
      >
        {mainAction}
      
      </PageTitle>

      {page === 'GST report' && (
        <>
          <GridStats
            items={[
              [
                'Output GST',
                INR(
                  -data.accounts
                    .filter((r) =>
                      ['cgst', 'sgst', 'igst']
                        .includes(str(r.code)),
                    )
                    .reduce(
                      (sum, r) =>
                        sum + num(r.amount),
                      0,
                    ),
                  true,
                ),
              ],
              [
                'Recorded input tax credit',
                INR(
                  data.accounts.find(
                    (r) => r.code === 'gstinput',
                  )?.amount,
                  true,
                ),
              ],
              [
                'GST sales before tax',
                INR(
                  data.taxReport?.totals.find(
                    (r) =>
                      r.type === 'sale' &&
                      r.tax_mode === 'GST',
                  )?.taxable,
                  true,
                ),
              ],
              [
                'GST purchases before tax',
                INR(
                  data.taxReport?.totals.find(
                    (r) =>
                      r.type === 'purchase' &&
                      r.tax_mode === 'GST',
                  )?.taxable,
                  true,
                ),
              ],
              [
                'Non-GST sales',
                INR(
                  data.taxReport?.totals.find(
                    (r) =>
                      r.type === 'sale' &&
                      r.tax_mode === 'Non-GST',
                  )?.amount,
                  true,
                ),
              ],
              [
                'Non-GST purchases',
                INR(
                  data.taxReport?.totals.find(
                    (r) =>
                      r.type === 'purchase' &&
                      r.tax_mode === 'Non-GST',
                  )?.amount,
                  true,
                ),
              ],
            ]}
          />

          {!data.taxReport && (
            <p className="form-error">
              Detailed GST report is unavailable.
              Refresh after the backend update.
              Classification totals are not verified.
            </p>
          )}

          
          
          {paginated && (
            <p>
              All matching records are accessible
              through pagination. Each page displays
              up to 25 records.
            </p>
          )}



          {data.taxReport?.totals.some(
            (r) => num(r.incomplete) > 0,
          ) && (
            <p>
              Some historical records have incomplete
              tax details. Historical tax totals may
              be incomplete.
            </p>
          )}
        </>
      )}

      {page === 'Daily summary' && (
        <GridStats
          items={[
            ["Today's sales", INR(data.dash.daily.sales, true)],
            ["Today's purchases", INR(data.dash.daily.purchases, true)],
            [
              'Cash movement',
              INR(
                data.books
                  .filter(
                    (r) => r.account === 'cash' && r.date === data.dash.today,
                  )
                  .reduce((a, r) => a + num(r.amount), 0),
                true,
              ),
            ],
            [
              'Posted entries',
              activeHistory.filter((r) => r.date === data.dash.today).length,
            ],
          ]}
        />
      )}
      {page === 'Stock valuation' && (
        <GridStats
          items={[
            ['Inventory at cost', INR(stock.cost, true)],
            [
              'Estimated metal value',
              data.dash.rate ? INR(stock.market, true) : '—',
            ],
            ['Gold fine weight', grams(stock.gold)],
            ['Silver fine weight', grams(stock.silver)],
          ]}
        />
      )}
      {book && (
        <div className="button-row">
          {create('Transfer funds', () =>
            open({
              kind: 'transfer',
              fields: {
                method: page === 'Cash book' ? 'cash' : 'bank',
                destination: page === 'Cash book' ? 'bank' : 'cash',
              },
            }),
          )}
          {create('Owner capital', () => open({ kind: 'capital' }))}
          {create('Owner drawings', () => open({ kind: 'drawings' }))}
        </div>
      )}
      {page === 'Profit and loss' ? (
        financial()
      ) : page === 'Business settings' ? (
        <section className="card sheet settings-sheet">
          <h2>Business profile & tax settings</h2>
          {demo && (
            <p>Illustrative GST configuration for this demonstration.</p>
          )}
          <FormSave
            submit={async (values) => {
              if (logo)
                values.logo = (await api<{ url: string }>('photo', logo)).url
              await api('settings', values)
              await refresh()
              setLogo(undefined)
              notice('Settings saved')
            }}
          >
            <div className="form-grid">
              {[
                ['Business name', 'name'],
                ['Owner display name', 'owner'],
                ['Address', 'address'],
                ['Phone', 'phone'],
            
                ['Email address', 'email'],
                ['Bank name', 'bankName'],
                ['Bank account number', 'bankAccount'],
                ['IFSC code', 'bankIfsc'],
                ['Bank branch', 'bankBranch'],

                ['GSTIN', 'gstin'],
                ['GST state code', 'state'],
                ['Default GST (%)', 'gst'],
                ['Default HSN / SAC', 'hsn'],
                ['Invoice terms', 'terms'],
                ['Daily backup hour IST (0–23, blank disables)', 'backupHour'],
              ].map(([label, name]) =>
                textInput(label, name, data.settings[name]),
              )}
              <Field label="Invoice logo (PNG, JPEG or WebP)">
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={(e) => setLogo(e.target.files?.[0])}
                />
              </Field>
            </div>
          </FormSave>
        </section>
      ) : (
        <section
          className={'card sheet ' + (inventory ? 'inventory-sheet' : '')}
        >
          {toolbar}
          
          
          {paginated && !taxCurrent ? (
            <p role="status">
              Loading accounting records...
            </p>
          ) : paginated && taxCurrent?.error ? (
            <p className="form-error" role="alert">
              {taxCurrent.error}
            </p>
          ) : inventory && layout === 'Gallery' ? (


            showing.length ? (
              <div className="gallery">
                {showing.map((r) => (
                  <button
                    className="product-card"
                    key={r.id}
                    
                    onClick={() =>
                      setForm({ kind: 'stock-group', row: r })
                    }
                  >
                    <div className="product-info">
                      <small>{r.metal} · {r.purity}‰</small>
                      <strong>{r.category}</strong>
                      <div>
                        <span>{grams(r.gross)}</span>
                        <Badge value={r.status} />
                      </div>
                    </div>
                  </button>
                ))}
              </div>
            ) : (
              <Empty text="No jewellery matches your filters" />
            )
          ) : (
            <Table
              rows={showing}
              columns={inventory ? [
                ['Jewellery type', 'category'],
                ['Metal', 'metal'],
                ['Purity', 'purity', v => v + '‰'],
                weight('Total weight', 'gross'),
                status,
              ] : columns}
              action={inventory
                ? r => setForm({ kind: 'stock-group', row: r })
                : action}

            />
          )}
          {total > 0 && (
            <div className="pagination">
              <span>
                {pageNo * rowLimit + 1}–
                {Math.min((pageNo + 1) * rowLimit, total)} of {total}
              </span>
              <button
                className="button subtle"
                disabled={!pageNo}
                onClick={() => setPageNo((p) => p - 1)}
              >
                Previous
              </button>
              <button
                className="button subtle"
                disabled={(pageNo + 1) * rowLimit >= total}
                onClick={() => setPageNo((p) => p + 1)}
              >
                Next
              </button>
            </div>
          )}
        </section>
      )}
      {actionError && (
        <p className="form-error" role="alert">
          {actionError}
        </p>
      )}
      {page === 'Backup and restore' && demo && (
        <section className="card sheet settings-sheet">
          <h2>Reset demonstration</h2>
          <p>
            Replace current demo records with the original fictional dataset.
          </p>
          <button
            className="button danger"
            onClick={() => {
              setConfirmError('')
              setConfirm({ id: 'demo', kind: 'reset' })
            }}
          >
            Reset Demo Data
          </button>
        </section>
      )}
      {form && (
        <Modal
          title={
            form.kind === 'party'
              ? p
                ? 'Edit party'
                : 'Add ' + partiesPage[page]
              : form.kind === 'rates'
                ? 'Set reference rates'
                : str(p?.name)
          }
          close={() => setForm(undefined)}
          wide={form.kind === 'statement'}
        >
          {form.kind === 'party' && (
            <FormSave
              submit={async (values) => {
                await api('parties', {
                  ...values,
                  type: partiesPage[page] || p?.type,
                  id: p?.id,
                })
                await refresh()
                setForm(undefined)
                notice('Party saved')
              }}
            >
              <div className="form-grid">
                {[
                  ['Name', 'name'],
                  ['Mobile', 'phone'],
                  ['Email', 'email'],
                  ['Address', 'address'],
                  ['GSTIN', 'gstin'],
                  ['Notes', 'notes'],
                ].map(([label, name]) =>
                  textInput(
                    label,
                    name,
                    str(p?.[name]),
                    name === 'email' ? 'email' : 'text',
                    name === 'name',
                  ),
                )}
              </div>
            </FormSave>
          )}
          {form.kind === 'rates' && (
            <FormSave
              label="Save reference rates"
              submit={async (values) => {
                await api('rates', {
                  ...values,
                  effective_at: new Date(
                    values.effective_at + ':00+05:30',
                  ).toISOString(),
                })
                await refresh()
                setForm(undefined)
                notice('Reference rates saved')
              }}
            >
              <div className="form-grid">
                {textInput(
                  'Gold ₹ per 10 g',
                  'gold',
                  data.dash.rate ? str(num(data.dash.rate.gold) / 100) : '',
                  'text',
                  true,
                )}
                {textInput(
                  'Gold reference purity (‰)',
                  'gold_basis',
                  str(data.dash.rate?.gold_basis || 999),
                  'number',
                  true,
                )}
                {textInput(
                  'Silver ₹ per kg',
                  'silver',
                  data.dash.rate ? str(num(data.dash.rate.silver) / 100) : '',
                  'text',
                  true,
                )}
                {textInput(
                  'Silver reference purity (‰)',
                  'silver_basis',
                  str(data.dash.rate?.silver_basis || 999),
                  'number',
                  true,
                )}
                {textInput(
                  'Effective date and time (IST)',
                  'effective_at',
                  new Date(Date.now() + 330 * 60000).toISOString().slice(0, 16),
                  'datetime-local',
                  true,
                )}
              </div>
            </FormSave>
          )}
        
          {p && form.kind === 'stock-group' && (
            <>
              <GridStats
                items={[
                  ['Jewellery type', p.category],
                  ['Metal', p.metal],
                  ['Total weight', grams(p.gross)],
                  ['Purity', p.purity + '‰'],
                  ['Acquisition cost', INR(p.cost, true)],
                  ['Status', p.status],
                ]}
              />

              <Table
                rows={itemRows.filter(
                  r => stockGroupKey(r) === p.id
                )}
                columns={[
                  formattedDate('Added on', 'created_at'),
                  weight('Weight', 'gross'),
                  money('Acquisition cost', 'cost'),
                  status,
                ]}
                action={itemDetails}
              />
            </>
          )}

          {p && form.kind === 'item' && (
            <div className="item-details">
              <ProductPhoto item={p} />
              <dl>
                {[
                  ['Category', p.category],
                  ['Metal and purity', p.metal + ' ' + p.purity + '‰'],
                  ['Gross', grams(p.gross)],
                  [
                    'Net',
                    grams(num(p.gross) - num(p.stone) - num(p.deductions)),
                  ],
                  ['Fine', grams(p.fine)],
                  ['Acquisition', INR(p.cost, true)],
                  ['Suggested price', INR(p.price, true)],
                  ['HUID', p.huid],
                  ['Supplier', p.supplier],
                  ['Stock location', p.location],
                  ['Status', p.status],
                  ['Notes', p.notes],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt>{k}</dt>
                    <dd>{v || '—'}</dd>
                  </div>
                ))}
              </dl>
              {['Available', 'Reserved', 'Under repair'].includes(
                str(p.status),
              ) && (
                <button
                  className="button subtle"
                  onClick={() => {
                    setForm(undefined)
                    open({ kind: 'adjustment', fields: { item: str(p.id) } })
                  }}
                >
                  Adjust stock status
                </button>
              )}
            </div>
          )}
          {p && form.kind === 'statement' && (
            <div>
              <p>
                {[p.phone, p.email, p.address, p.gstin]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <GridStats
                items={[
                  ['Opening INR', INR(p.opening, true)],
                  ['Closing INR', INR(p.money, true)],
                  ['INR receivable', INR(p.money_receivable, true)],
                  ['INR payable / credit', INR(p.money_payable, true)],
                  ['Opening fine gold', grams(p.gold_opening)],
                  ['Opening fine silver', grams(p.silver_opening)],
                  ['Fine gold receivable', grams(p.gold_receivable)],
                  ['Fine gold payable', grams(p.gold_payable)],
                  ['Fine silver receivable', grams(p.silver_receivable)],
                  ['Fine silver payable', grams(p.silver_payable)],
                ]}
              />
              {statementError && <p className="form-error">{statementError}</p>}
              <Table
                rows={statement}
                columns={[
                  formattedDate('Date', 'date'),
                  ['Entry', 'description'],
                  money('INR', 'money'),
                  weight('Gold', 'gold'),
                  weight('Silver', 'silver'),
                ]}
              />
              <footer className="modal-actions">
                <button
                  className="button subtle"
                  
                  disabled={
                    statementReady !== str(p.id) ||
                    Boolean(statementError)
                  }
                  onClick={() =>
                    csv(
                      str(p.name) +
                        '-Ledger-' +
                        from +
                        '-to-' +
                        to,
                      statement,
                      [
                        {
                          key: 'date',
                          label: 'Date',
                          unit: 'date',
                        },
                        {
                          key: 'reference',
                          label: 'Reference',
                        },
                        {
                          key: 'description',
                          label: 'Particulars',
                        },
                        {
                          key: 'money',
                          label: 'INR Movement',
                          unit: 'inr',
                        },
                        {
                          key: 'gold',
                          label: 'Gold (g)',
                          unit: 'grams',
                        },
                        {
                          key: 'silver',
                          label: 'Silver (g)',
                          unit: 'grams',
                        },
                      ],
                    )
                  }

                >
                  Export CSV
                </button>
                <button
                  className="button subtle"
                  onClick={() => window.print()}
                >
                  Print / PDF
                </button>
               
                <button
                  className="button primary"
                  style={{
                    background: '#128C7E',
                    borderColor: '#128C7E',
                    color: '#ffffff',
                  }}
                  disabled={
                    statementReady !== str(p.id) ||
                    Boolean(statementError)
                  }
                  onClick={() =>
                    void shareLedger(p)
                  }
                >
                  <MessageCircle size={17} />
                  Share Ledger
                </button>

                  <button
                  className="button primary"
                  onClick={() => setForm({ kind: 'party', row: p })}
                >
                  Edit profile
                </button>
              </footer>
            </div>
          )}
          {p && form.kind === 'job' && (
            <>
              <GridStats
                items={[
                                    ['Karigar', p.karigar],
                  ['Metal', p.metal],
                  ['Pending fine weight', grams(p.fine)],
                  ['Date recorded', date(p.created_at)],
                ]}
              />
              {p.status === 'Open' && (
                <footer className="modal-actions">
                  <button
                    className="button primary"
                    onClick={() => {
                      setForm(undefined)
                      open({
                        kind: 'job-receive',
                        party: str(p.party_id),
                        fields: {
                          job: str(p.id),
                          purity: p.metal === 'Silver' ? '925' : '916',
                        },
                      })
                    }}
                  >
                    Receive jewellery or metal
                  </button>
                </footer>
              )}
            </>
          )}
          {p && form.kind === 'order' && (
            <>
              <GridStats
                items={[
                  ['Customer', p.customer],
                  ['Status', p.status],
                  ['Open cash credit', INR(p.credit, true)],
                  ['Open metal advance', grams(p.advance_fine)],
                  ['Agreed metal credit', INR(p.advance_value, true)],
                  ['Delivery', date(p.expected)],
                ]}
              />
              <p>{p.notes}</p>
              {p.rate_terms && <p>{p.rate_terms}</p>}
              {p.photo && (
                <img
                  className="product-photo order-photo"
                  src={str(p.photo)}
                  alt="Jewellery design reference"
                />
              )}
              <footer className="modal-actions">
                {!['Delivered', 'Cancelled'].includes(str(p.status)) && (
                  <button
                    className="button subtle"
                    onClick={() => {
                      setForm(undefined)
                      open({
                        kind: 'order-status',
                        party: str(p.party_id),
                        fields: { order: str(p.id) },
                      })
                    }}
                  >
                    Update status
                  </button>
                )}
                {p.status === 'Ready for delivery' && (
                  <button
                    className="button primary"
                    onClick={() => {
                      setForm(undefined)
                      open({
                        kind: 'sale',
                        party: str(p.party_id),
                        fields: {
                          order: str(p.id),
                          [p.metal === 'Silver' ? 'silverRate' : 'rate']:
                            String(num(p.rate) / 100),
                        },
                      })
                    }}
                  >
                    Convert to sale
                  </button>
                )}
              </footer>
            </>
          )}
        </Modal>
      )}
      {draft && (
        <Modal title="Saved draft" close={() => setDraft(undefined)}>
          <p>
            {title(draft.type)} · {date(draft.date)}
          </p>
          {actionError && (
            <p className="form-error" role="alert">
              {actionError}
            </p>
          )}
          <footer className="modal-actions">
            <button
              className="button danger"
              disabled={actionBusy}
              onClick={() => {
                setActionError('')
                setConfirm({ id: str(draft.id), kind: 'delete draft' })
                setConfirmError('')
                setDraft(undefined)
              }}
            >
              Delete draft
            </button>
            <button
              className="button primary"
              disabled={actionBusy}
              onClick={async () => {
                setActionBusy(true)
                setActionError('')
                try {
                  const source = await api<{
                    id: string
                    type: string
                    date: string
                    party_id: string
                    fields: Record<string, string | string[]>
                  }>('drafts/' + draft.id)
                  const { items, ...fields } = source.fields
                  setDraft(undefined)
                  open({
                    kind: source.type,
                    date: source.date,
                    draftId: source.id,
                    party: source.party_id,
                    items: Array.isArray(items) ? items : undefined,
                    fields: fields as Record<string, string>,
                  })
                } catch (e) {
                  setActionError((e as Error).message)
                } finally {
                  setActionBusy(false)
                }
              }}
            >
              Edit draft
            </button>
          </footer>
        </Modal>
      )}
      {confirm && (
        <Modal
          title={
            confirm.kind === 'reset'
              ? 'Reset demonstration data'
              : confirm.kind === 'delete draft'
                ? 'Delete draft'
                : 'Restore backup'
          }
          close={() => {
            if (!confirmBusy) setConfirm(undefined)
          }}
        >
          <p>
            {confirm.kind === 'reset'
              ? 'Replace all current demonstration business records with the original sample data?'
              : confirm.kind === 'delete draft'
                ? 'Delete this unposted draft?'
                : 'Replace the current business records with this backup? A pre-restore snapshot will be created.'}
          </p>
          {confirmError && (
            <p className="form-error" role="alert">
              {confirmError}
            </p>
          )}
          <footer className="modal-actions">
            <button
              className="button subtle"
              disabled={confirmBusy}
              onClick={() => setConfirm(undefined)}
            >
              Cancel
            </button>
            <button
              className="button danger"
              disabled={confirmBusy}
              onClick={async () => {
                setConfirmBusy(true)
                setConfirmError('')
                try {
                  await api(
                    confirm.kind === 'reset'
                      ? 'demo-reset'
                      : confirm.kind === 'delete draft'
                        ? 'drafts/delete'
                        : 'restore',
                    confirm.kind === 'reset'
                      ? { confirm: 'RESET DEMO' }
                      : { id: confirm.id, confirm: 'RESTORE' },
                  )
                  await refresh()
                  setConfirm(undefined)
                  notice(
                    confirm.kind === 'delete draft'
                      ? 'Draft deleted'
                      : 'Records restored',
                  )
                } catch (e) {
                  setConfirmError((e as Error).message)
                } finally {
                  setConfirmBusy(false)
                }
              }}
            >
              {confirmBusy ? 'Restoring…' : 'Confirm ' + confirm.kind}
            </button>
          </footer>
        </Modal>
      )}
    </>
  )
}
