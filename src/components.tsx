
import { useEffect, useRef, type ReactNode } from 'react'
import { ChevronDown, Gem, Inbox, X } from 'lucide-react'
import { str, type Row } from './data'

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand">
      <div className="brand-mark">
        <img alt="" src="/mark.svg" />
      </div>
      {!compact && (
        <div>
          <strong>SONI JEWEL'S</strong>
          <small>JEWELLERY MANAGEMENT SUITE</small>
        </div>
      )}
    </div>
  )
}
export function Field({
  label,
  children,
}: {
  label: string
  children: ReactNode
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  )
}
export function Select({
  children,
  ...props
}: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select-control">
      <select {...props}>{children}</select>
      <ChevronDown size={15} />
    </span>
  )
}
export function Empty({ text = 'No matching records' }: { text?: string }) {
  return (
    <div className="empty">
      <Inbox size={25} />
      <strong>{text}</strong>
    </div>
  )
}
export function Modal({
  title,
  children,
  close,
  wide = false,
}: {
  title: string
  children: ReactNode
  close: () => void
  wide?: boolean
}) {
  const dialog = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    dialog.current?.showModal()
  }, [])
  return (
    <dialog
      ref={dialog}
      className={'modal ' + (wide ? 'wide' : '')}
      onCancel={close}
      onClick={(event) => {
        if (event.target === dialog.current) close()
      }}
    >
      <div className="modal-inner">
        <header>
          <h2>{title}</h2>
          <button
            className="icon-button"
            type="button"
            aria-label="Close"
            onClick={close}
          >
            <X size={20} />
          </button>
        </header>
        {children}
      </div>
    </dialog>
  )
}
export type Column = [
  label: string,
  key: string,
  format?: (value: Row[string], row: Row) => ReactNode,
]
export function Table({
  rows,
  columns,
  action,
}: {
  rows: Row[]
  columns: Column[]
  action?: (row: Row) => void
}) {
  return rows.length ? (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            {columns.map(([label]) => (
              <th key={label}>{label}</th>
            ))}
            {action && <th>Details</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, index) => (
            <tr key={str(row.id) + '-' + index}>
              {columns.map(([label, key, format]) => (
                <td key={label}>
                  {format ? format(row[key], row) : (row[key] ?? '—')}
                </td>
              ))}
              {action && (
                <td>
                  <button className="text-button" onClick={() => action(row)}>
                    View
                  </button>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  ) : (
    <Empty />
  )
}
export function Badge({ value }: { value: unknown }) {
  const name = str(value)
  const color = /Available|Posted|Closed|Delivered|Ready/.test(name)
    ? 'green'
    : /Reversed|Cancelled|Sold/.test(name)
      ? 'gray'
      : 'gold'
  return (
    <span className={'status ' + color}>
      <i />
      {name}
    </span>
  )
}
export function ProductPhoto({ item }: { item: Row }) {
  const category = str(item.category)
  const slug: Record<string, string> = {
    Rings: 'ring',
    Earrings: 'earrings',
    Necklaces: 'necklace',
    Chains: 'necklace',
    Bangles: 'bangle',
    Bracelets: 'bangle',
    Pendants: 'ring',
    Anklets: 'bangle',
    Coins: 'ring',
    Bars: 'bangle',
    Mangalsutra: 'necklace',
  }
  return item.photo || slug[category] ? (
    <img
      loading="lazy"
      className={
        'product-photo ' +
        (item.metal === 'Silver' && !item.photo ? 'silver' : '')
      }
      alt={str(item.name)}
      src={str(item.photo) || '/jewels/' + slug[category] + '.webp'}
    />
  ) : (
    <div className="product-placeholder">
      <Gem size={38} />
    </div>
  )
}
