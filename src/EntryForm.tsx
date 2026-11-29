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
  'job-issue': 'Issue metal to karigar',
  'job-receive': 'Receive manufactured jewellery',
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
    ...entry.fields,
  }
  const [fields, setFields] = useState<Record<string, string>>(initial)
  const [party, setParty] = useState(entry.party || '')
  const [localParties, setLocalParties] = useState<Row[]>([])
  const [createCustomer, setCreateCustomer] = useState(false)
  const [customerName, setCustomerName] = useState('')
  const [customerPhone, setCustomerPhone] = useState('')
  const [partySearch, setPartySearch] = useState('')
  const [postedDate, setDate] = useState(entry.date || day())
  const [search, setSearch] = useState('')
  const [selected, setSelected] = useState<string[]>(entry.items || [])
  const [photo, setPhoto] = useState<File>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const requestId = useRef(entry.draftId || crypto.randomUUID())
  const photoUrl = useRef(entry.fields?.photo || '')
  const set = (key: string, value: string) =>
    setFields((prev) => ({
      ...prev,
      [key]: value,
      ...(key === 'metal'
        ? { purity: value === 'Silver' ? '925' : '916' }
        : {}),
    }))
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
  const spec: Record<string, Spec[]> = {
    sale: [
      amount('rate', 'Gold rate (₹ / fine g)'),
      amount('silverRate', 'Silver rate (₹ / fine g)'),
      drop('makingMode', 'Making charge basis', [
        ['fixed', 'Fixed per piece'],
        ['gram', 'Per net gram'],
        ['percent', 'Percent of metal value'],
      ]),
      amount('making', 'Making charge / percentage'),
      amount('stoneValue', 'Stone charges (₹)'),
      amount('discount', 'Invoice discount (₹)'),
      field('supply', 'Place of supply (state code)'),
      amount('gst', 'GST (%)'),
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
      rate,
      amount('making', 'Making charges (₹)'),
      amount('stoneValue', 'Stone charges (₹)'),
      amount('charges', 'Other charges (₹)'),
      amount('discount', 'Discount (₹)'),
      amount('tax', 'Input tax (₹)'),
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
      name,
      ...geometry,
      amount('cost', 'Opening acquisition cost (₹)'),
      ...fullItem,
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
      field('name', 'Expected finished product', 'text', true),
      drop(
        'lot',
        'Stock lot',
        data.lots
          .filter((r) => r.grade !== 'order-advance')
          .map((r) => [
            str(r.id),
            str(r.metal) +
              ' ' +
              r.purity +
              '‰ · ' +
              r.grade +
              ' · ' +
              grams(r.fine),
          ]),
        true,
      ),
      gross,
      field('expected', 'Expected completion', 'date', true),
    ],
    'job-receive': [
      drop(
        'job',
        'Open job',
        data.jobs
          .filter((r) => r.party_id === party && r.status === 'Open')
          .map((r) => [str(r.id), str(r.name) + ' · ' + grams(r.fine)]),
        true,
      ),
      field('name', 'Finished jewellery name'),
      purity,
      gross,
      weight('stone', 'Stone weight (g)'),
      weight('deductions', 'Other deductions (g)'),
      weight('returned', 'Unused fine metal returned (g)'),
      weight('waste', 'Approved fine wastage (g)'),
      amount('labour', 'Labour charges (₹)'),
      paid,
      method,
      ...fullItem,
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
  const available = data.items.filter((r) => r.status === 'Available')
  const current = selected
    .map((id) => available.find((r) => r.id === id))
    .filter((r): r is Row => !!r)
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
  const estimated =
    (kind === 'stock'
      ? asMoney('cost')
      : Math.round((fine * asMoney('rate')) / 1000)) +
    asMoney('making') +
    asMoney('stoneValue') +
    asMoney('charges') +
    asMoney('tax') -
    asMoney('discount')
  const taxable = current.reduce(
    (sum, row) => {
      const negotiated = asMoney(row.metal === 'Silver' ? 'silverRate' : 'rate')
      const value = negotiated
        ? Math.round((num(row.fine) * negotiated) / 1000)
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
  const saleTotal =
    taxable +
    Math.round((taxable * Number(fields.gst || data.settings.gst)) / 100)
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
      if (kind === 'sale' && !draft && !selected.length)
        throw new Error('Add at least one item to the invoice')
      const values: Record<string, string | string[]> = { ...fields }
      for (const key of Object.keys(values))
        if (!values[key]) delete values[key]
      if (photo && !photoUrl.current)
        photoUrl.current = (await api<{ url: string }>('photo', photo)).url
      if (photoUrl.current) values.photo = photoUrl.current
      if (kind === 'sale') values.items = selected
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
                setFields((prev) => ({
                  ...prev,
                  order: '',
                  job: '',
                  exchange: '',
                }))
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
      {kind === 'sale' && (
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
      <div className="form-grid">
        {spec[kind]?.map(({ key, label, type, options, required }) => (
          <Field key={key} label={label}>
            {options ? (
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
                value={fields[key] || ''}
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
          <span>
            Estimated total <b>{INR(estimated, true)}</b>
          </span>
        </div>
      )}
      {kind === 'sale' && (
        <div className="estimate">
          <span>
            Taxable <b>{INR(taxable, true)}</b>
          </span>
          <span>
            Estimated invoice <b>{INR(saleTotal, true)}</b>
          </span>
          <small>Exchange credit applies after GST.</small>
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
