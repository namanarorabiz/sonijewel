import { useState } from 'react'

import {
  Download,
  Printer,
  RotateCcw,
  MessageCircle,
} from 'lucide-react'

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
  const d = record.data
  const items = d.items as Row[]
  const config = d.config as Record<string, string>
  const customer = d.customer as Row
  const taxes = d.taxes as Row
  const request = (d.request ?? {}) as Row

  const taxMode = str(d.taxMode)
  const nonGst = taxMode === 'non-gst'

  const totalTax =
    num(taxes.cgst) +
    num(taxes.sgst) +
    num(taxes.igst)

  const legacy =
    taxMode !== 'gst' &&
    taxMode !== 'non-gst'

  const invoiceTitle = nonGst
    ? 'Non-GST Sales Invoice'
    : taxMode === 'gst' || totalTax > 0
      ? 'GST Tax Invoice'
      : 'Sales Invoice'

  const originalRate = str(
    request.gst ?? config.gst,
  ).trim()

  const gstRate =
    typeof d.gstRateBps === 'number'
      ? d.gstRateBps / 100
      : /^\d{1,3}(\.\d{1,2})?$/.test(
            originalRate,
          )
        ? Number(originalRate)
        : null

  const showRate =
    !nonGst &&
    gstRate !== null &&
    gstRate >= 0 &&
    gstRate <= 100

  const paise = record.amount % 100

  const taxRows: [string, unknown][] =
    nonGst
      ? []
      : [
          [
            num(taxes.cgst) > 0 && showRate
              ? `CGST @ ${Number(gstRate) / 2}%`
              : 'CGST',
            taxes.cgst,
          ],
          [
            num(taxes.sgst) > 0 && showRate
              ? `SGST @ ${Number(gstRate) / 2}%`
              : 'SGST',
            taxes.sgst,
          ],
          [
            num(taxes.igst) > 0 && showRate
              ? `IGST @ ${gstRate}%`
              : 'IGST',
            taxes.igst,
          ],
        ]

  const totals: [string, unknown][] = [
    ['Stone charges', d.stones],
    ['Discount', -num(d.discount)],

    [
      nonGst
        ? 'Value before tax'
        : 'Taxable value',
      d.taxable,
    ],

    ...taxRows,

    ['Invoice total', record.amount],
    ['Exchange adjustment', d.exchangeCredit],
    ['Order cash advance applied', d.orderCredit],
    ['Order metal advance applied', d.orderMetalCredit],
    ['Amount received', d.paid],
    ['INR balance due', d.dueMoney],
    ['Metal due at agreed INR value', d.agreedValue],
  ]

  
  if (!compact) {
    const subtotal = items.reduce(
      (sum, item) => sum + num(item.metalValue), 0
    )

    const making = items.reduce(
      (sum, item) => sum + num(item.labour), 0
    )

    const splitAmount = (value: unknown) => {
      const amount = num(value)
      return [
        (amount < 0 ? '-' : '') +
          Math.floor(Math.abs(amount) / 100)
            .toLocaleString('en-IN'),
        String(Math.abs(amount) % 100).padStart(2, '0'),
      ]
    }

    const amountCells = (value: unknown) => {
      const [rs, p] = splitAmount(value)
      return (
        <>
          <td className="bill-number">{rs}</td>
          <td className="bill-number">{p}</td>
        </>
      )
    }

    const summaryRows: [string, unknown][] = [
      ['Making charges etc.', making],
      ...(num(d.stones)
        ? [['Stone charges', d.stones] as [string, unknown]]
        : []),
      ...(num(d.discount)
        ? [['Discount', -num(d.discount)] as [string, unknown]]
        : []),
      [nonGst ? 'Value before tax' : 'Taxable value', d.taxable],
      ...taxRows,
      ['Total', record.amount],
    ]

    const settlementRows = totals.slice(
      totals.findIndex(([label]) => label === 'Invoice total') + 1
    )

    return (
      <article className="invoice traditional-invoice">
        <header className="bill-header">
          <h3>{nonGst ? 'NON-GST SALES INVOICE' :
            legacy && !totalTax ? 'SALES INVOICE' : 'TAX INVOICE'}</h3>

          <div className="bill-reference">
            <span>Date: {date(record.date)}</span>
            <span>INVOICE NO: {record.reference}</span>
          </div>

          {config.logo && (
            <img className="bill-logo" src={config.logo}
              alt={config.name} />
          )}

          <h1>{config.name}</h1>
          <div>{config.address}</div>
          <div>
            Ph. No.: {config.phone}
            {config.email && ' | Email: ' + config.email}
          </div>

          {config.gstin && (
            <strong>GSTIN No.: {config.gstin}</strong>
          )}

          {demo && (
            <p>Fictional demonstration invoice</p>
          )}
        </header>

        <section className="bill-parties">
          <div>
            <p><b>Name:</b> {customer.name}</p>
            <p><b>Address:</b> {customer.address}</p>
            <p><b>State code:</b> {
              str(customer.gstin).slice(0, 2) || str(d.supply)
            }</p>
            <p><b>GSTIN No.:</b> {customer.gstin || '—'}</p>
          </div>
          <div>
            <p><b>Transport:</b> {str(request.transport) || '—'}</p>
            <p><b>GR. No.:</b> {str(request.grNo) || '—'}</p>
            <p><b>Ph. No.:</b> {customer.phone || '—'}</p>
            <p><b>Place of supply:</b> {str(d.supply)}</p>
          </div>
        </section>

        {nonGst && Boolean(d.taxReason) && (
          <p>Tax treatment: {str(d.taxReason)}</p>
        )}

        <div className="bill-table-wrap">
          <table className="bill-table">
            <colgroup>
              <col style={{ width: '7%' }} />
              <col style={{ width: '31%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '12%' }} />
              <col style={{ width: '13%' }} />
              <col style={{ width: '16%' }} />
              <col style={{ width: '5%' }} />
            </colgroup>

            <thead>
              <tr>
                <th>S. No.</th>
                <th>DESCRIPTION OF GOODS</th>
                <th>HSN CODE</th>
                <th>QTY (g)</th>
                <th>RATE</th>
                <th colSpan={2}>AMOUNT<br />Rs. &nbsp; P.</th>
              </tr>
            </thead>

            <tbody>
              {items.map((item, index) => (
                <tr className="bill-item" key={index}>
                  <td>{index + 1}</td>
                  <td>
                    <b>{item.name}</b>
                    <br />
                    {item.metal} · {item.purity}‰
                    {Boolean(item.huid) && (
                      <><br />HUID: {item.huid}</>
                    )}
                    {num(item.gross) !== num(item.net) && (
                      <><br />Gross: {grams(item.gross)}</>
                    )}
                  </td>
                  <td>{config.hsn}</td>
                  <td>{grams(
                    d.pricingBasis === 'net'
                      ? item.net : item.fine
                  )}</td>
                  <td>
                    {num(item.rate)
                      ? INR(item.rate, true) + '/g'
                      : 'Item price'}
                  </td>
                  {amountCells(item.metalValue)}
                </tr>
              ))}

              {items.length < 6 && (
                <tr className="bill-filler">
                  <td /><td /><td /><td />
                  <td /><td /><td />
                </tr>
              )}

              <tr>
                <td colSpan={3} />
                <th colSpan={2}>Sub Total</th>
                {amountCells(subtotal)}
              </tr>

              {summaryRows.map(([label, value], index) => (
                <tr
                  key={label}
                  className={label === 'Total'
                    ? 'bill-grand-total' : 'bill-summary'}
                >
                  {index === 0 && (
                    <td colSpan={3} rowSpan={2}
                      className="bill-words">
                      <b>TOTAL INVOICE VALUE (IN WORDS)</b>
                      <p>
                        {title(words(Math.floor(record.amount / 100)))}
                        {' rupees'}
                        {paise ? ' and ' + words(paise) + ' paise' : ''}
                        {' only'}
                      </p>
                    </td>
                  )}

                  {index === 2 && (
                    <td colSpan={3}
                      rowSpan={summaryRows.length - 2}
                      className="bill-bank">
                      <b>Bank Details:</b>
                      <p>Bank Account Number: {config.bankAccount || '—'}</p>
                      <p>IFSC Code: {config.bankIfsc || '—'}</p>
                      <p>Bank Name: {config.bankName || '—'}</p>
                      {config.bankBranch && (
                        <p>Branch: {config.bankBranch}</p>
                      )}
                    </td>
                  )}

                  <th colSpan={2}>{label}</th>
                  {amountCells(value)}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="bill-settlement">
          {settlementRows.map(([label, value]) => (
            <div key={label}>
              <span>{label}</span>
              <b>{INR(value, true)}</b>
            </div>
          ))}

          {num(d.metalDue) > 0 && (
            <div>
              <span>Fine metal due</span>
              <b>{grams(d.metalDue)} {str(d.metal)}</b>
            </div>
          )}
        </div>

        <footer className="bill-footer">
          <div>
            <b>Terms & Conditions</b>
            <p>{config.terms}</p>
          </div>

          <div className="bill-signature">
            Receiver's signature
          </div>

          <div>
            <b>For {config.name}</b>
            <div className="bill-signature">
              Authorised Signatory
            </div>
          </div>
        </footer>
      </article>
    )
  }


  return (
    <article
      className={
        'invoice ' +
        (compact ? 'compact' : '')
      }
    >
      <header className="invoice-header">
        <div>
          {config.logo ? (
            <img
              className="invoice-logo"
              src={config.logo}
              alt={config.name}
            />
          ) : (
            <Brand />
          )}

          <strong>{config.name}</strong>

          <p>
            {config.address}
            <br />

            {[
              config.phone,
              config.gstin
                ? 'GSTIN ' + config.gstin
                : '',
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>

        <div>
          <h2>{invoiceTitle}</h2>

          <strong>{record.reference}</strong>

          <p>
            {date(record.date)}
            <br />

            Place of supply {str(d.supply)}

            {showRate && (
              <>
                <br />
                GST rate: {gstRate}%
              </>
            )}

            {nonGst && (
              <>
                <br />
                GST not charged
              </>
            )}
          </p>

          {demo && (
            <small>
              Fictional demonstration invoice
            </small>
          )}
        </div>
      </header>

      <div className="invoice-customer">
        <small>BILL TO</small>

        <strong>{customer.name}</strong>

        <span>{customer.address}</span>

        {customer.gstin && (
          <span>GSTIN {customer.gstin}</span>
        )}
      </div>

      {nonGst && Boolean(d.taxReason) && (
        <p>
          <strong>Tax treatment: </strong>
          {str(d.taxReason)}
        </p>
      )}

      {legacy && totalTax === 0 && (
        <small>
          Historical invoice — original tax
          classification was not recorded.
        </small>
      )}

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
                  {r.sku}
                  {config.hsn &&
                    ' · HSN ' + config.hsn}
                  {r.huid &&
                    ' · HUID ' + r.huid}
                </small>
              </>
            ),
          ],

          [
            'Purity',
            'purity',
            (v, r) =>
              r.metal + ' ' + v + '‰',
          ],

          [
            'Gross / net',
            'gross',
            (v, r) =>
              grams(v) +
              ' / ' +
              grams(r.net),
          ],

          [
                        d.pricingBasis === 'net'
              ? 'Net rate'
              : 'Fine rate',
            'rate',
            (v) =>
              v
                ? INR(v, true) + '/g'
                : 'Item price',
          ],

          [
            'Making',
            'labour',
            (v) => INR(v, true),
          ],

          [
            'Value',
            'metalValue',
            (v, r) =>
              INR(
                num(v) + num(r.labour),
                true,
              ),
          ],
        ]}
      />

      <div className="invoice-totals">
        {totals.map(([label, value], index) => (
          <div
            key={label}
            style={
              label === 'Invoice total'
                ? {
                    borderTop:
                      '1px solid var(--border)',
                    paddingTop: 5,
                    fontSize: '0.9rem',
                  }
                : index === 6
                  ? {
                      borderTop: 'none',
                      paddingTop: 0,
                      fontSize: 'inherit',
                    }
                  : undefined
            }
          >
            <span>{label}</span>

            <strong>
              {INR(value, true)}
            </strong>
          </div>
        ))}

        {num(d.metalDue) > 0 && (
          <div>
            <span>Fine metal due</span>

            <strong>
              {grams(d.metalDue)}{' '}
              {str(d.metal ?? request.metal)}
            </strong>
          </div>
        )}
      </div>

      <p className="invoice-words">
        Amount in words ·{' '}

        {title(
          words(
            Math.floor(record.amount / 100),
          ),
        )}{' '}

        rupees

        {paise
          ? ' and ' + words(paise) + ' paise'
          : ''}{' '}

        only
      </p>

      <footer className="invoice-footer">
        <span>{config.terms}</span>

        <strong>
          Authorised signature
        </strong>
      </footer>
    </article>
  )
}

function PurchaseVoucher({
  record,
  demo,
  compact,
}: {
  record: Transaction
  demo: boolean
  compact: boolean
}) {
  const d = record.data

  const config =
    (d.config ?? {}) as Row

  const supplier =
    (d.supplier ?? {}) as Row

  const request =
    (d.request ?? {}) as Row

  const taxes =
    (d.taxes ?? {}) as Row

  const journal =
    (d.journal ?? []) as Row[]

  const taxMode = str(d.taxMode)

  const taxLabel =
    taxMode === 'gst'
      ? 'GST purchase'
      : taxMode === 'non-gst'
        ? 'Non-GST purchase'
        : 'Historical purchase'

  const payable = journal.length
    ? -journal
        .filter((r) => r.account === 'ap')
        .reduce(
          (sum, r) => sum + num(r.amount),
          0,
        )
    : undefined

  const moneyText = (value: unknown) =>
    value == null
      ? '—'
      : INR(value, true)

  const totals: [string, unknown][] = [
    ['Value before tax', d.taxable],

    ...(taxMode === 'gst'
      ? [
          ['CGST', taxes.cgst],
          ['SGST', taxes.sgst],
          ['IGST', taxes.igst],
        ] as [string, unknown][]
      : []),

    ['Total tax recorded', taxes.total ?? d.tax],
    ['Invoice total', record.amount],
    ['Amount paid', d.paid],
    ['Metal settlement value', d.agreedValue],
    ['Payable at posting', payable],
    ['Recorded ITC', d.inputTax],
    ['Inventory acquisition cost', d.cost],
  ]

  return (
    <article
      className={
        'invoice ' +
        (compact ? 'compact' : '')
      }
    >
      <header className="invoice-header">
        <div>
          {config.logo ? (
            <img
              className="invoice-logo"
              src={str(config.logo)}
              alt={str(config.name)}
            />
          ) : (
            <Brand />
          )}

          <strong>{config.name}</strong>

          <p>
            {config.address}
            <br />

            {config.phone}

            {config.gstin && (
              <>
                <br />
                GSTIN {config.gstin}
              </>
            )}
          </p>
        </div>

        <div>
          <h2>Purchase Voucher</h2>

          <strong>{record.reference}</strong>

          <p>
            {date(record.date)}
            <br />
            {taxLabel}
          </p>

          {demo && (
            <small>
              Fictional demonstration voucher
            </small>
          )}
        </div>
      </header>

      <div className="invoice-customer">
        <small>SUPPLIER</small>

        <strong>
          {supplier.name ||
            record.party ||
            'Supplier'}
        </strong>

        <span>{supplier.address}</span>

        {supplier.gstin && (
          <span>
            GSTIN {supplier.gstin}
          </span>
        )}

        <span>
          Supplier invoice:{' '}
          {str(d.invoice ?? request.invoice) ||
            '—'}
        </span>
      </div>

      <p>
        <strong>{record.description}</strong>
      </p>

      <Table
        rows={[
          {
            metal: str(d.metal),
            purity: num(d.purity),
            mode: str(d.mode),
                        net: num(d.net),
            fine: num(d.fine),
            rate: num(d.rate),
            quantity: num(d.quantity ?? 1),
          },
        ]}
        columns={[
          ['Metal', 'metal'],
          [
            'Purity',
            'purity',
            (v) => str(v) + '‰',
          ],
          ['Purchase type', 'mode', title],
          ['Quantity', 'quantity'],
                    
          ...(d.pricingBasis === 'net'
            ? ([['Net weight', 'net', grams]] as [string, string, typeof grams][])
            : []),

          ['Fine weight', 'fine', grams],
          [
                        d.pricingBasis === 'net'
              ? 'Net rate'
              : 'Fine rate',
            'rate',
            (v) => INR(v, true) + '/g',
          ],
        ]}
      />

      {taxMode === 'gst' && (
        <p>
          GST rate:{' '}
          {d.gstRateBps == null
            ? '—'
            : num(d.gstRateBps) / 100 + '%'}
          {' · '}
          Supplier state:{' '}
          {str(d.supplierState) || '—'}
          {' · '}
          Place of supply:{' '}
          {str(d.supply) || '—'}
        </p>
      )}

      {taxMode === 'non-gst' && (
        <p>
          Tax treatment: {str(d.taxReason)}
        </p>
      )}

      <div className="invoice-totals">
        {totals.map(([label, value]) => (
          <div
            key={label}
            style={{
              borderTop:
                label === 'Invoice total'
                  ? '1px solid var(--border)'
                  : 'none',
              paddingTop:
                label === 'Invoice total'
                  ? 5
                  : 0,
              fontSize:
                label === 'Invoice total'
                  ? '0.95rem'
                  : 'inherit',
            }}
          >
            <span>{label}</span>

            <strong>
              {moneyText(value)}
            </strong>
          </div>
        ))}

        {num(d.pendingMetal) > 0 && (
          <div>
            <span>Fine metal payable</span>

            <strong>
              {grams(d.pendingMetal)}{' '}
              {str(d.metal)}
            </strong>
          </div>
        )}
      </div>

      {record.amount >= 0 && (
        <p className="invoice-words">
          Amount in words ·{' '}
          {title(
            words(
              Math.floor(record.amount / 100),
            ),
          )}{' '}
          rupees
          {record.amount % 100
            ? ' and ' +
              words(record.amount % 100) +
              ' paise'
            : ''}{' '}
          only
        </p>
      )}

      {Boolean(d.notes) && (
        <p>Notes: {str(d.notes)}</p>
      )}

      <p>
        <small>
          Internal purchase record. Not a
          substitute for the supplier's tax
          invoice. Amounts represent the
          original posting, not the current
          outstanding balance.
        </small>
      </p>

      <footer className="invoice-footer">
        <span>Prepared by accounts</span>

        <strong>
          Authorised signature
        </strong>
      </footer>
    </article>
  )
}


function MoneyVoucher({
  record,
  demo,
  compact,
}: {
  record: Transaction
  demo: boolean
  compact: boolean
}) {
  const d = record.data

  const receipt =
    record.type === 'receipt'

  const config =
    (d.config ?? {}) as Row

  const party =
    (d.partyDetails ?? {}) as Row

  const methods: Record<string, string> = {
    cash: 'Cash',
    bank: 'Bank transfer',
    upi: 'UPI',
    card: 'Card',
  }

  const method =
    methods[record.method] ||
    title(record.method)

  const journal =
    (d.journal ?? []) as Row[]

  const account = receipt ? 'ar' : 'ap'

  const settlement = journal.length
    ? Math.abs(
        journal
          .filter(
            (r) => r.account === account,
          )
          .reduce(
            (sum, r) =>
              sum + num(r.amount),
            0,
          ),
      )
    : undefined

  return (
    <article
      className={
        'invoice ' +
        (compact ? 'compact' : '')
      }
    >
      <header className="invoice-header">
        <div>
          {config.logo ? (
            <img
              className="invoice-logo"
              src={str(config.logo)}
              alt={str(config.name)}
            />
          ) : (
            <Brand />
          )}

          <strong>{config.name}</strong>

          <p>
            {config.address}

            {config.phone && (
              <>
                <br />
                {config.phone}
              </>
            )}

            {config.gstin && (
              <>
                <br />
                GSTIN {config.gstin}
              </>
            )}
          </p>
        </div>

        <div>
          <h2>
            {receipt
              ? 'Receipt Voucher'
              : 'Payment Voucher'}
          </h2>

          <strong>
            {record.reference}
          </strong>

          <p>{date(record.date)}</p>

          {demo && (
            <small>
              Fictional demonstration voucher
            </small>
          )}
        </div>
      </header>

      <div className="invoice-customer">
        <small>
          {receipt
            ? 'RECEIVED FROM'
            : 'PAID TO'}
        </small>

        <strong>
          {party.name ||
            record.party ||
            'General account'}
        </strong>

        <span>{party.address}</span>

        {party.gstin && (
          <span>
            GSTIN {party.gstin}
          </span>
        )}
      </div>

      <Table
        rows={[
          {
            label: 'Transaction reference',
            value: record.reference,
          },
          {
            label: 'Payment method',
            value: method || '—',
          },
          {
            label: 'Particulars',
            value: record.description,
          },
          {
            label: receipt
              ? 'Receivable settled'
              : 'Payable settled',

            value:
              settlement == null
                ? '—'
                : INR(settlement, true),
          },
        ]}
        columns={[
          ['Particulars', 'label'],
          ['Details', 'value'],
        ]}
      />

      <div className="invoice-totals">
        <div
          style={{
            borderTop:
              '1px solid var(--border)',
            paddingTop: 8,
            fontSize: '1rem',
          }}
        >
          <span>
            {receipt
              ? 'Amount received'
              : 'Amount paid'}
          </span>

          <strong>
            {INR(record.amount, true)}
          </strong>
        </div>
      </div>

      {record.amount >= 0 && (
        <p className="invoice-words">
          Amount in words ·{' '}

          {title(
            words(
              Math.floor(
                record.amount / 100,
              ),
            ),
          )}{' '}

          rupees

          {record.amount % 100
            ? ' and ' +
              words(record.amount % 100) +
              ' paise'
            : ''}{' '}

          only
        </p>
      )}

      {Boolean(d.notes) && (
        <p>
          Notes: {str(d.notes)}
        </p>
      )}

      <p>
        <small>
          This voucher records the monetary
          settlement posted on the stated
          date. It is not a tax invoice or
          independent bank confirmation.
        </small>
      </p>

      <footer className="invoice-footer">
        <span>
          Prepared by accounts
        </span>

        <strong>
          Authorised signature
        </strong>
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
  
  async function exportJournal() {
    if (!journal?.length) {
      notice('No accounting entries to export.')
      return
    }

    try {
      const snapshot = await api<
        import('./data').Snapshot
      >(
        'snapshot?from=' +
          record.date +
          '&to=' +
          record.date,
      )

      const accounts = new Map(
        snapshot.accounts.map((r) => [
          str(r.code),
          str(r.label),
        ]),
      )

      const parties = new Map(
        snapshot.parties.map((r) => [
          str(r.id),
          str(r.name),
        ]),
      )

      const rows: Row[] = journal.map((r) => ({
        reference: record.reference,
        date: record.date,
        account:
          accounts.get(str(r.account)) ||
          title(r.account),
        party: r.party
          ? parties.get(str(r.party)) ||
            'Unknown party'
          : '',
        debit: Math.max(num(r.amount), 0),
        credit: Math.max(-num(r.amount), 0),
      }))

      rows.push({
        reference: '',
        date: '',
        account: 'TOTAL',
        party: '',
        debit: rows.reduce(
          (sum, r) => sum + num(r.debit),
          0,
        ),
        credit: rows.reduce(
          (sum, r) => sum + num(r.credit),
          0,
        ),
      })

      csv(
        record.reference + '-Journal',
        rows,
        [
          {
            key: 'reference',
            label: 'Transaction Reference',
          },
          {
            key: 'date',
            label: 'Date',
            unit: 'date',
          },
          {
            key: 'account',
            label: 'Account',
          },
          {
            key: 'party',
            label: 'Party Name',
          },
          {
            key: 'debit',
            label: 'Debit (INR)',
            unit: 'inr',
          },
          {
            key: 'credit',
            label: 'Credit (INR)',
            unit: 'inr',
          },
        ],
      )

      notice('Journal exported successfully.')
    } catch (e) {
      notice((e as Error).message)
    }
  }


  async function sharePDF(file: File) {
    const row = record as unknown as Row

    if (num(row.is_reversed)) {
      notice('This transaction is reversed.')
      return
    }

    if (
      !file.name.toLowerCase().endsWith('.pdf')
    ) {
      notice('Please select a PDF document.')
      return
    }

    const config =
      (record.data.config ?? {}) as Row

    const business = str(
      config.name || "Soni Jewel's",
    )

    const message = [
      ...(demo ? ['DEMO DOCUMENT'] : []),
      business,
      'Dear ' +
        (record.party || 'Customer'),
      'Document: ' + record.reference,
      'Date: ' + date(record.date),
      '',
      'Please find the document attached.',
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
          title: record.reference,
          text: message,
          files: [file],
        })

        return
      } catch (e) {
        if (
          (e as Error).name === 'AbortError'
        ) {
          return
        }
      }
    }

    notice(
      'Open WhatsApp using Share on WhatsApp and attach your saved PDF manually.',
    )
  }


  function shareWhatsApp() {
    const d = record.data
    const row = record as unknown as Row
    const config = (d.config ?? {}) as Row

    if (num(row.is_reversed)) {
      notice('This transaction is reversed.')
      return
    }

    let phone = str(row.party_phone)
      .replace(/\D/g, '')

    if (phone.length === 11 &&
        phone.startsWith('0')) {
      phone = phone.slice(1)
    }

    if (phone.length === 10) {
      phone = '91' + phone
    }

    if (!/^[1-9]\d{7,14}$/.test(phone)) {
      notice(
        'Please save a valid party mobile number first.',
      )
      return
    }

    const labels: Record<string, string> = {
      sale: 'Sales Invoice',
      purchase: 'Purchase Voucher',
      receipt: 'Receipt Voucher',
      payment: 'Payment Voucher',
    }

    const lines = [
      ...(demo ? ['DEMO DOCUMENT'] : []),

      '*' +
        str(config.name || "Soni Jewel's") +
        '*',

      '*' + labels[record.type] + '*',

      '',
      'Dear ' + (record.party || 'Customer'),
      '',
      'Reference: ' + record.reference,
      'Date: ' + date(record.date),
      'Particulars: ' + record.description,
      'Amount: ' + INR(record.amount, true),
    ]

    if (
      ['sale', 'purchase'].includes(record.type)
    ) {
      if (d.taxable != null) {
        lines.push(
          'Value before tax: ' +
            INR(d.taxable, true),
        )
      }

      const taxes = (d.taxes ?? {}) as Row

      for (const key of [
        'cgst', 'sgst', 'igst',
      ]) {
        if (num(taxes[key]) > 0) {
          lines.push(
            key.toUpperCase() + ': ' +
              INR(taxes[key], true),
          )
        }
      }

      if (d.paid != null) {
        lines.push(
          'Amount settled in money: ' +
            INR(d.paid, true),
        )
      }
    } else {
      lines.push(
        'Payment method: ' +
          title(record.method),
      )
    }

    lines.push(
      '',
      'Thank you.',
      str(config.name || "Soni Jewel's"),
    )

    window.open(
      'https://wa.me/' +
        phone +
        '?text=' +
        encodeURIComponent(lines.join('\n')),
      '_blank',
      'noopener,noreferrer',
    )
  }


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
            ([key, v]) =>
              typeof v === 'string' ||
              (key === 'stockLines' && Array.isArray(v))
          )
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
        <Invoice
          record={record}
          demo={demo}
          compact={compact}
        />
      ) : record.type === 'purchase' ? (
        <PurchaseVoucher
          record={record}
          demo={demo}
          compact={compact}
        />
      
      ) : ['receipt', 'payment'].includes(
        record.type,
      ) ? (
        <MoneyVoucher
          record={record}
          demo={demo}
          compact={compact}
        />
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
                        onClick={() => void exportJournal()}
          >
            <Download size={15} /> Journal CSV
          </button>
        )}
                        {[
          'sale',
          'purchase',
          'receipt',
          'payment',
        ].includes(record.type) && (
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
            
            {!num(
              (record as unknown as Row)
                .is_reversed,
            ) && (
              <button
                className="button primary"
                style={{
                  background: '#128C7E',
                  borderColor: '#128C7E',
                  color: '#ffffff',
                }}
                onClick={shareWhatsApp}
              >
                <MessageCircle size={17} />
                Share on WhatsApp
              </button>
            )}

            {!num(
              (record as unknown as Row)
                .is_reversed,
            ) && (
              <label
                className="button subtle"
                style={{
                  cursor: 'pointer',
                  color: '#128C7E',
                }}
              >
                <MessageCircle size={17} />
                Share PDF

                <input
                  type="file"
                  accept=".pdf,application/pdf"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file =
                      e.currentTarget.files?.[0]

                    e.currentTarget.value = ''

                    if (file) {
                      await sharePDF(file)
                    }
                  }}
                />
              </label>
            )}

          </>
        )}
      </footer>
    </div>
  )
}
