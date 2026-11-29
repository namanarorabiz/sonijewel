import { useState } from 'react'
import { Download, Printer, RotateCcw } from 'lucide-react'
import { Brand, Field, Select, Table } from './components'
import {
  api,
  csv,
  date,
  grams,
  INR,
  num,
  str,
  title,
  type Row,
  type Transaction,
} from './data'
import type { EntryState } from './EntryForm'

const smallWords = [
  'zero',
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
  'ten',
  'eleven',
  'twelve',
  'thirteen',
  'fourteen',
  'fifteen',
  'sixteen',
  'seventeen',
  'eighteen',
  'nineteen',
]
const tens = [
  '',
  '',
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
]
function words(n: number): string {
  if (n < 20) return smallWords[n]
  if (n < 100)
    return tens[Math.floor(n / 10)] + (n % 10 ? ' ' + words(n % 10) : '')
  const [base, label]: [number, string] =
    n >= 1e7
      ? [1e7, 'crore']
      : n >= 1e5
        ? [1e5, 'lakh']
        : n >= 1000
          ? [1000, 'thousand']
          : [100, 'hundred']
  return (
    words(Math.floor(n / base)) +
    ' ' +
    label +
    (n % base ? ' ' + words(n % base) : '')
  )
}
function Invoice({
  record,
  demo,
  compact,
}: {
  record: Transaction
  demo: boolean
  compact: boolean
}) {
  const d = record.data,
    items = d.items as Row[],
    config = d.config as Record<string, string>,
    customer = d.customer as Row,
    taxes = d.taxes as Row,
    paise = record.amount % 100
  return (
    <article className={'invoice ' + (compact ? 'compact' : '')}>
      <header className="invoice-header">
        <div>
          {config.logo ? (
            <img className="invoice-logo" src={config.logo} alt={config.name} />
          ) : (
            <Brand />
          )}
          <strong>{config.name}</strong>
          <p>
            {config.address}
            <br />
            {[config.phone, config.gstin ? 'GSTIN ' + config.gstin : '']
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <div>
          <h2>GST Tax Invoice</h2>
          <strong>{record.reference}</strong>
          <p>
            {date(record.date)}
            <br />
            Place of supply {str(d.supply)}
          </p>
          {demo && <small>Fictional demonstration invoice</small>}
        </div>
      </header>
      <div className="invoice-customer">
        <small>BILL TO</small>
        <strong>{customer.name}</strong>
        <span>{customer.address}</span>
        {customer.gstin && <span>GSTIN {customer.gstin}</span>}
      </div>
      <Table
        rows={items}
        columns={[
          [
            'Description',
            'name',
            (v, r) => (
              <>
                <strong>{v}</strong>
                <br />
                <small>
                  {r.sku} · HSN {config.hsn} {r.huid && ' · HUID ' + r.huid}
                </small>
              </>
            ),
          ],
          ['Purity', 'purity', (v, r) => r.metal + ' ' + v + '‰'],
          ['Gross / net', 'gross', (v, r) => grams(v) + ' / ' + grams(r.net)],
          [
            'Fine rate',
            'rate',
            (v) => (v ? INR(v, true) + '/g' : 'Item price'),
          ],
          ['Making', 'labour', (v) => INR(v, true)],
          ['Value', 'metalValue', (v, r) => INR(num(v) + num(r.labour), true)],
        ]}
      />
      <div className="invoice-totals">
        {[
          ['Stone charges', d.stones],
          ['Discount', -num(d.discount)],
          ['Taxable value', d.taxable],
          ['CGST', taxes.cgst],
          ['SGST', taxes.sgst],
          ['IGST', taxes.igst],
          ['Invoice total', record.amount],
          ['Exchange adjustment', d.exchangeCredit],
          ['Order cash advance applied', d.orderCredit],
          ['Order metal advance applied', d.orderMetalCredit],
          ['Amount received', d.paid],
          ['INR balance due', d.dueMoney],
          ['Metal due at agreed INR value', d.agreedValue],
        ].map(([label, value]) => (
          <div key={str(label)}>
            <span>{str(label)}</span>
            <strong>{INR(value, true)}</strong>
          </div>
        ))}
        {num(d.metalDue) > 0 && (
          <div>
            <span>Fine metal due</span>
            <strong>
              {grams(d.metalDue)} {str((d.request as Row).metal)}
            </strong>
          </div>
        )}
      </div>
      <p className="invoice-words">
        Amount in words · {title(words(Math.floor(record.amount / 100)))} rupees
        {paise ? ' and ' + words(paise) + ' paise' : ''} only
      </p>
      <footer className="invoice-footer">
        <span>{config.terms}</span>
        <strong>Authorised signature</strong>
      </footer>
    </article>
  )
}
export default function TransactionDetail({
  record,
  demo,
  refresh,
  close,
  notice,
  replace,
}: {
  record: Transaction
  demo: boolean
  refresh: () => Promise<void>
  close: () => void
  notice: (value: string) => void
  replace: (entry: EntryState) => void
}) {
  const [compact, setCompact] = useState(false),
    [correct, setCorrect] = useState(false),
    [reason, setReason] = useState(''),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false)
  const journal = record.data.journal as Row[] | undefined,
    metal = record.data.metals as Row[] | undefined
  const canReverse = record.type !== 'reversal'
  async function correction(withReplacement: boolean) {
    setBusy(true)
    setError('')
    try {
      await api('reverse', { id: record.id, reason })
      await refresh()
      close()
      notice('Reversal posted')
      if (withReplacement) {
        const original = record.data.request as Record<string, unknown>
        const fields = Object.fromEntries(
          Object.entries(original ?? {}).filter(
            ([, v]) => typeof v === 'string',
          ),
        ) as Record<string, string>
        replace({
          kind: record.type,
          fields,
          items: Array.isArray(original?.items) ? original.items : undefined,
          party: str((record as unknown as Row).party_id),
        })
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="transaction-detail">
      {record.type === 'sale' ? (
        <Invoice record={record} demo={demo} compact={compact} />
      ) : (
        <div className="transaction-info">
          <div>
            <small>
              {title(record.type)} · {date(record.date)}
            </small>
            <h3>{record.description}</h3>
            <p>{record.party || 'General account'}</p>
          </div>
          <strong>{INR(record.amount, true)}</strong>
        </div>
      )}
      <details className="journal-details" open={record.type !== 'sale'}>
        <summary>Accounting entries</summary>
        <Table
          rows={journal || []}
          columns={[
            ['Account', 'account', title],
            ['Debit', 'amount', (v) => (num(v) > 0 ? INR(v, true) : '—')],
            [
              'Credit',
              'amount',
              (v) => (num(v) < 0 ? INR(-num(v), true) : '—'),
            ],
          ]}
        />
        {Boolean(metal?.length) && (
          <Table
            rows={metal || []}
            columns={[
              ['Metal', 'metal'],
              ['Account', 'account', title],
              ['Fine movement', 'fine', grams],
            ]}
          />
        )}
      </details>
      {record.data.reason !== undefined && <p>{str(record.data.reason)}</p>}
      {correct && (
        <div className="correction">
          <p>
            Post a reversal to undo this entry in the books. The original
            remains in transaction history.
          </p>
          <Field label="Reason for correction">
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
            />
          </Field>
          {error && (
            <p className="form-error" role="alert">
              {error}
            </p>
          )}
          <footer className="modal-actions">
            <button
              className="button danger"
              disabled={busy || reason.trim().length < 4}
              onClick={() => correction(false)}
            >
              Confirm reversal
            </button>
            <button
              className="button primary"
              disabled={busy || reason.trim().length < 4}
              onClick={() => correction(true)}
            >
              Reverse and enter replacement
            </button>
          </footer>
        </div>
      )}
      <footer className="modal-actions detail-actions">
        {canReverse && !correct && (
          <button className="button subtle" onClick={() => setCorrect(true)}>
            <RotateCcw size={15} /> Correct entry
          </button>
        )}
        {journal && (
          <button
            className="button subtle"
            onClick={() => csv(record.reference, journal)}
          >
            <Download size={15} /> Journal CSV
          </button>
        )}
        {record.type === 'sale' && (
          <>
            <Select
              aria-label="Print format"
              value={compact ? 'compact' : 'a4'}
              onChange={(e) => setCompact(e.target.value === 'compact')}
            >
              <option value="a4">A4</option>
              <option value="compact">Compact</option>
            </Select>
            <button className="button primary" onClick={() => window.print()}>
              <Printer size={16} /> Print / PDF
            </button>
          </>
        )}
      </footer>
    </div>
  )
}
