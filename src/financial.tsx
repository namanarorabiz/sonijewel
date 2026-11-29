import { ArrowDownLeft, ArrowUpRight } from 'lucide-react'
import { Badge } from './components'
import { date, INR, num, title, type Row, type Snapshot } from './data'

export const signed = (rows: Row[], key: string, field = 'amount') =>
  num(rows.find((row) => row.account === key)?.[field])
export function summary(d: Snapshot) {
  const s = (key: string) => signed(d.dash.period, key)
  const revenue = -s('sales'),
    cogs = s('cogs'),
    expenses = s('expense') + s('adjust'),
    other = -s('income')
  return {
    revenue,
    cogs,
    expenses,
    other,
    gross: revenue - cogs,
    net: revenue - cogs + other - expenses,
  }
}
export function stockSummary(d: Snapshot) {
  const aggregate = [...d.dash.inventory, ...d.dash.raw, ...d.dash.wip]
  const fine = (metal: string) =>
    aggregate
      .filter((r) => r.metal === metal)
      .reduce((a, r) => a + num(r.fine), 0)
  const cost = aggregate.reduce((a, r) => a + num(r.cost), 0)
  const rate = d.dash.rate
  const market = (metal: string) =>
    rate
      ? Math.round(
          (fine(title(metal)) * num(rate[metal])) /
            (num(rate[metal + '_basis']) * (metal === 'gold' ? 10 : 1000)),
        )
      : 0
  return {
    gold: fine('Gold'),
    silver: fine('Silver'),
    cost,
    market: market('gold') + market('silver'),
  }
}
export const activityColumns: [
  string,
  string,
  ((v: Row[string], r: Row) => React.ReactNode)?,
][] = [
  [
    'Transaction',
    'description',
    (v, r) => (
      <div className="txn-name">
        <span className={'txn-icon ' + (r.type === 'sale' ? 'mint' : 'sand')}>
          {r.type === 'sale' ? (
            <ArrowDownLeft size={16} />
          ) : (
            <ArrowUpRight size={16} />
          )}
        </span>
        <div>
          <strong>{v}</strong>
          <small>{r.reference}</small>
        </div>
      </div>
    ),
  ],
  ['Type', 'type', title],
  ['Party', 'party', (v) => v || '—'],
  ['Date', 'date', date],
  ['Amount', 'amount', (v) => <strong>{INR(v, true)}</strong>],
  ['Status', 'status', (v) => <Badge value={v} />],
]
