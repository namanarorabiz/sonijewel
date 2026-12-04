export type Row = Record<string, string | number | null | undefined>
export interface Snapshot {
  dash: {
    today: string
    daily: Row
    period: Row[]
    balances: Row[]
    inventory: Row[]
    raw: Row[]
    wip: Row[]
    chart: Row[]
    categories: Row[]
    methods: Row[]
    expenses: Row[]
    activity: Row[]
    orders: Row[]
    rate?: Row
    outstanding: Row
  }
  items: Row[]
  lots: Row[]
  parties: Row[]
  jobs: Row[]
  orders: Row[]
  history: Row[]
  rates: Row[]
  accounts: Row[]
  settings: Record<string, string>
  audit: Row[]
  backups: Row[]
  books: Row[]
  metalbook: Row[]
    drafts: Row[]
  taxReport?: {
    from: string
    to: string
    rows: Row[]
    totals: Row[]
    totalCount: number
    truncated: boolean
  }
}
export type Transaction = {
  id: string
  reference: string
  type: string
  date: string
  party: string | null
  description: string
  amount: number
  method: string
  data: Record<string, unknown>
}
export const INR = (x: unknown, cents = false) =>
  new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    minimumFractionDigits: cents ? 2 : 0,
    maximumFractionDigits: cents ? 2 : 0,
  }).format(Number(x ?? 0) / 100)
export const num = (x: unknown) => Number(x ?? 0)
export const grams = (x: unknown) =>
  new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  }).format(num(x) / 1000) + ' g'
export const date = (x: unknown) =>
  typeof x === 'string' && /^\d{4}-\d\d-\d\d/.test(x)
    ? x.slice(0, 10).split('-').reverse().join('/')
    : '—'
export const day = () =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
export const offset = (days: number) =>
  new Date(new Date(day() + 'T12:00:00Z').getTime() + days * 86400000)
    .toISOString()
    .slice(0, 10)
export const title = (x: unknown) =>
  String(x ?? '')
    .replaceAll('-', ' ')
    .replace(/^./, (c) => c.toUpperCase())
export const str = (x: unknown) => String(x ?? '')
export const rate1000 = (rate: Row | undefined, metal: string) =>
  rate
    ? Math.round(
        (num(rate[metal]) * 1000) /
          (num(rate[metal + '_basis']) * (metal === 'gold' ? 10 : 1000)),
      ) / 100
    : 0
export const FIELD_CATEGORIES = [
  'Rings',
  'Earrings',
  'Necklaces',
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
export const METHOD_OPTIONS = [
  ['cash', 'Cash'],
  ['bank', 'Bank transfer'],
  ['upi', 'UPI'],
  ['card', 'Card'],
] as const
export async function api<T>(path: string, body?: unknown): Promise<T> {
  const response = await fetch(
    '/api/' + path,
    body === undefined
      ? undefined
      : body instanceof File
        ? { method: 'POST', headers: { 'Content-Type': body.type }, body }
        : {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
          },
  )
  const data = await response.json()
  if (!response.ok)
    throw new Error((data as { error?: string }).error || 'Request failed')
  return data as T
}
export type CsvColumn = {
  key: string
  label: string
  unit?: 'inr' | 'grams' | 'date' | 'text'
}

export function csv(
  name: string,
  data: Row[],
  columns?: CsvColumn[],
) {
  if (!data.length) return

  const keys = Array.from(
    new Set(
      data.flatMap((row) => Object.keys(row)),
    ),
  )

  const fields: CsvColumn[] =
    columns ?? keys.map((key) => ({
      key,
      label: key
        .replaceAll('_', ' ')
        .replace(/\b\w/g, (c) =>
          c.toUpperCase(),
        ),
    }))

  const format = (
    value: unknown,
    unit?: CsvColumn['unit'],
  ) => {
    if (value == null || value === '') {
      return ''
    }

    if (
      unit === 'inr' &&
      Number.isFinite(Number(value))
    ) {
      return (Number(value) / 100)
        .toFixed(2)
    }

    if (
      unit === 'grams' &&
      Number.isFinite(Number(value))
    ) {
      return (Number(value) / 1000)
        .toFixed(3)
    }

    if (unit === 'date') {
      return date(value)
    }

    return String(value)
  }

  const cell = (value: unknown) => {
    let text = String(value ?? '')

    if (
      /^[\s]*[=+@]/.test(text) ||
      /^[\s]*-(?!\d+(?:\.\d+)?$)/.test(text) ||
      /^[\t\r\n]/.test(text)
    ) {
      text = "'" + text
    }

    return '"' +
      text.replaceAll('"', '""') +
      '"'
  }

  const body = [
    fields
      .map((field) => cell(field.label))
      .join(','),

    ...data.map((row) =>
      fields
        .map((field) =>
          cell(
            format(
              row[field.key],
              field.unit,
            ),
          ),
        )
        .join(','),
    ),
  ].join('\r\n')

  const url = URL.createObjectURL(
    new Blob(
      ['\uFEFF', body],
      {
        type: 'text/csv;charset=utf-8',
      },
    ),
  )

  const link = document.createElement('a')

  link.href = url

  link.download =
    name.replace(
      /[^a-zA-Z0-9_-]/g,
      '-',
    ) +
    '-' +
    day() +
    '.csv'

  document.body.appendChild(link)
  link.click()
  link.remove()

  setTimeout(
    () => URL.revokeObjectURL(url),
    1000,
  )
}
