import {
  Banknote,
  ChartNoAxesColumnIncreasing,
  IndianRupee,
  Clock3,
  Coins,
  Gem,
  Plus,
  ReceiptIndianRupee,
  ShoppingBag,
  TrendingUp,
  Wallet,
} from 'lucide-react'
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  Bar,
  BarChart,
} from 'recharts'
import { animate, motion, useReducedMotion } from 'framer-motion'
import { useEffect, useState } from 'react'
import { Badge, Table } from './components'
import { date, grams, INR, num, str, type Snapshot } from './data'
import { shortcuts } from './navigation'
import { activityColumns, signed, stockSummary, summary } from './financial'

const compact = (x: number) =>
  x === 0
    ? '₹0'
    : new Intl.NumberFormat('en-IN', {
        notation: 'compact',
        currency: 'INR',
        style: 'currency',
        maximumFractionDigits: 1,
      }).format(x / 100)
const month = (x: unknown) =>
  new Date(str(x) + '-15T12:00:00Z').toLocaleDateString('en-IN', {
    month: 'short',
    timeZone: 'Asia/Kolkata',
  })
function Amount({ value }: { value: number }) {
  const reduced = useReducedMotion()
  const [shown, setShown] = useState(value)
  useEffect(() => {
    if (reduced) {
      setShown(value)
      return
    }
    const animation = animate(0, value, {
      duration: 0.65,
      ease: 'easeOut',
      onUpdate: setShown,
    })
    return () => animation.stop()
  }, [value, reduced])
  return <span aria-label={INR(value)}>{INR(shown)}</span>
}
export default function Dashboard({
  data,
  open,
  go,
  detail,
}: {
  data: Snapshot
  open: (kind: string) => void
  go: (page: string) => void
  detail: (id: string) => void
}) {
  const d = data.dash,
    s = summary(data),
    stock = stockSummary(data),
    rates = d.rate
  const [chart, setChart] = useState('Sales & purchases')
  const hour = Number(
    new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Kolkata',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(new Date()),
  )
  const greeting =
    hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening'
  const metrics = [
    [
      "Today's sales",
      num(d.daily.sales),
      ShoppingBag,
      'green',
      'Retail invoices',
    ],
    [
      "Today's purchases",
      num(d.daily.purchases),
      ReceiptIndianRupee,
      'gold',
      'Supplier invoices',
    ],
    [
      'Monthly revenue',
      -signed(d.period, 'sales', 'month'),
      ChartNoAxesColumnIncreasing,
      'violet',
      'Excluding GST',
    ],
    ['Net profit', s.net, TrendingUp, 'green', 'Selected period'],
  ] as const
  const metalsChart = chart === 'Inventory by metal'
  const dataPoints = metalsChart
    ? [
        { name: 'Gold', amount: stock.gold },
        { name: 'Silver', amount: stock.silver },
      ]
    : chart === 'Revenue by category'
      ? d.categories
      : chart === 'Payment methods'
        ? d.methods
        : chart === 'Expenses'
          ? d.expenses
          : chart === 'Receivables & payables'
            ? [
                { name: 'Receivables', amount: d.outstanding.receivables },
                { name: 'Payables', amount: d.outstanding.payables },
              ]
            : d.chart
  return (
    <>
      <div className="hero">
        <div className="hero-copy">
          <div className="hero-kicker">
            <span /> BUSINESS OVERVIEW
          </div>
          <h1>
            {greeting}, {data.settings.owner}.
          </h1>
          <p>Here's what’s happening across your jewellery business today.</p>
          <button className="button hero-button" onClick={() => open('sale')}>
            <Plus size={17} /> New sale
          </button>
        </div>
      </div>
      <section className="metric-grid" aria-label="Business metrics">
        {metrics.map(([label, value, Icon, tone, legend], index) => (
          <motion.article
            className="card metric"
            key={label}
            initial={{ opacity: 0, y: 5 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.035 }}
          >
            <div className="metric-top">
              <span className={'metric-icon ' + tone}>
                <Icon size={18} />
              </span>
              <span>{label}</span>
            </div>
            <strong>
              <Amount value={value} />
            </strong>
            <div className="metric-note">
              <span /> {legend}
            </div>
          </motion.article>
        ))}
      </section>
      <div className="analytics-grid">
        <section className="card chart-card">
          <header className="section-head">
            <div>
              <h2>Business performance</h2>
              <p>Financial activity across the selected period</p>
            </div>
            <label className="sr-only" htmlFor="chart">
              Chart view
            </label>
            <select
              id="chart"
              className="chart-select"
              value={chart}
              onChange={(e) => setChart(e.target.value)}
            >
              {[
                'Sales & purchases',
                'Monthly profit',
                'Revenue by category',
                'Payment methods',
                'Expenses',
                'Receivables & payables',
                'Inventory by metal',
              ].map((c) => (
                <option key={c}>{c}</option>
              ))}
            </select>
          </header>
          {chart === 'Sales & purchases' && (
            <div className="chart-legend">
              <span>
                <i />
                Sales
              </span>
              <span>
                <i />
                Purchases
              </span>
            </div>
          )}
          <div className="chart-body">
            {dataPoints.length === 0 ? (
              <div className="chart-empty">No activity in this period</div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                {chart === 'Sales & purchases' || chart === 'Monthly profit' ? (
                  <AreaChart
                    data={dataPoints}
                    margin={{ left: 0, right: 12, top: 12, bottom: 2 }}
                  >
                    <defs>
                      <linearGradient
                        id="salesArea"
                        x1="0"
                        y1="0"
                        x2="0"
                        y2="1"
                      >
                        <stop
                          offset="0%"
                          stopColor="#c6a45e"
                          stopOpacity=".34"
                        />
                        <stop
                          offset="100%"
                          stopColor="#c6a45e"
                          stopOpacity=".03"
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      vertical={false}
                      stroke="#ede7df"
                      strokeDasharray="4 4"
                    />
                    <XAxis
                      dataKey="month"
                      tickFormatter={month}
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                      tickMargin={10}
                    />
                    <YAxis
                      width={58}
                      tickFormatter={compact}
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <Tooltip
                      labelFormatter={month}
                      formatter={(v) => INR(v, true)}
                    />
                    {chart === 'Sales & purchases' ? (
                      <>
                        <Area
                          name="Purchases"
                          dataKey="purchases"
                          type="monotone"
                          stroke="#a79c8e"
                          strokeWidth={2}
                          strokeDasharray="5 4"
                          fill="transparent"
                        />
                        <Area
                          name="Sales"
                          dataKey="sales"
                          type="monotone"
                          stroke="#a7833b"
                          strokeWidth={2.5}
                          fill="url(#salesArea)"
                        />
                      </>
                    ) : (
                      <Area
                        name="Net profit"
                        dataKey="profit"
                        type="monotone"
                        stroke="#a7833b"
                        strokeWidth={2.5}
                        fill="url(#salesArea)"
                      />
                    )}
                  </AreaChart>
                ) : (
                  <BarChart
                    data={dataPoints}
                    margin={{ left: 0, right: 8, top: 8, bottom: 0 }}
                  >
                    <CartesianGrid
                      vertical={false}
                      stroke="#ede7df"
                      strokeDasharray="4 4"
                    />
                    <XAxis
                      dataKey="name"
                      tickLine={false}
                      axisLine={false}
                      fontSize={10}
                    />
                    <YAxis
                      width={58}
                      tickFormatter={
                        metalsChart
                          ? (v) =>
                              (Number(v) / 1000).toLocaleString('en-IN') + ' g'
                          : compact
                      }
                      tickLine={false}
                      axisLine={false}
                      fontSize={11}
                    />
                    <Tooltip
                      formatter={(v) => (metalsChart ? grams(v) : INR(v, true))}
                    />
                    <Bar
                      name={metalsChart ? 'Fine weight' : 'Amount'}
                      dataKey="amount"
                      fill="#b89747"
                      radius={[5, 5, 0, 0]}
                    />
                  </BarChart>
                )}
              </ResponsiveContainer>
            )}
          </div>
        </section>
        <section className="card rate-card">
          <header className="section-head">
            <div>
              <h2>Metal rates</h2>
              <p>
                {rates
                  ? 'Owner-entered reference rates'
                  : 'No reference rates entered'}
              </p>
            </div>
            <span className="rate-badge">
              <i /> {rates ? 'Reference' : 'Unset'}
            </span>
          </header>
          <div className="rates">
            {[
              ['24K gold', 'gold', 1000, '/ 10 g'],
              ['22K gold', 'gold', 916, '/ 10 g'],
              ['18K gold', 'gold', 750, '/ 10 g'],
              ['Fine silver', 'silver', 1000, '/ kg'],
            ].map(([label, key, purity, unit], i) => (
              <div className="rate-row" key={label}>
                <span className={'metal-disc ' + (i === 3 ? 'silver' : '')}>
                  <Coins size={16} />
                </span>
                <div>
                  <strong>{label}</strong>
                  <small>{purity}‰ indicative</small>
                </div>
                <div className="rate-amount">
                  <strong>
                    {rates
                      ? INR(
                          (num(rates[key]) * Number(purity)) /
                            num(rates[key + '_basis']),
                        )
                      : '—'}
                  </strong>
                  <small>{unit}</small>
                </div>
              </div>
            ))}
          </div>
          <div className="rate-foot">
            <span>
              <Clock3 size={13} />
              {rates
                ? 'Updated ' +
                  date(rates.effective_at) +
                  ' · ' +
                  new Date(str(rates.effective_at)).toLocaleTimeString(
                    'en-IN',
                    {
                      hour: '2-digit',
                      minute: '2-digit',
                      timeZone: 'Asia/Kolkata',
                    },
                  )
                : 'Awaiting update'}
            </span>
            <button className="text-button" onClick={() => go('Metal rates')}>
              Manage rates
            </button>
          </div>
        </section>
      </div>
      <section className="card quick">
        <header className="section-head">
          <div>
            <h2>Quick actions</h2>
            <p>Start a transaction or manage stock</p>
          </div>
        </header>
        <div className="quick-grid">
          {shortcuts.map(([label, kind, Icon]) => (
            <button key={kind} onClick={() => open(kind)}>
              <span>
                <Icon size={18} />
              </span>
              {label}
            </button>
          ))}
        </div>
      </section>
      <div className="secondary-grid">
        <section className="card secondary">
          <header className="section-head">
            <div>
              <h2>Cash & outstanding</h2>
              <p>Current book balances</p>
            </div>
            <Wallet size={20} />
          </header>
          <div className="statement-grid">
            {[
              ['Cash in hand', signed(d.balances, 'cash')],
              ['Bank balance', signed(d.balances, 'bank')],
              ['Receivables', num(d.outstanding.receivables)],
              ['Payables', num(d.outstanding.payables)],
              ['Gross profit', s.gross],
              [
                'Clearing accounts',
                signed(d.balances, 'upi') + signed(d.balances, 'card'),
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{INR(value)}</strong>
              </div>
            ))}
          </div>
        </section>
        <section className="card secondary">
          <header className="section-head">
            <div>
              <h2>Inventory position</h2>
              <p>Raw, finished and work in progress</p>
            </div>
            <Gem size={20} />
          </header>
          <div className="statement-grid">
            {[
              ['Gold stock', grams(stock.gold)],
              [
                'Silver stock',
                grams(stock.silver) +
                  ' · ' +
                  (stock.silver / 1000000).toFixed(3) +
                  ' kg',
              ],
              [
                'Jewellery cost',
                INR(d.inventory.reduce((a, r) => a + num(r.cost), 0)),
              ],
              [
                'Estimated metal value',
                rates ? INR(stock.market) : 'Set rates to estimate',
              ],
              ['Open orders', d.orders.length],
              [
                'With karigars',
                d.wip
                  .map((r) => str(r.metal) + ' ' + grams(r.fine))
                  .join(' · ') || '0.000 g',
              ],
            ].map(([label, value]) => (
              <div key={label}>
                <span>{label}</span>
                <strong>{value}</strong>
              </div>
            ))}
          </div>
          <div
            className="stock-bar"
            aria-label="Gold and silver stock by fine weight"
          >
            <span
              style={{
                width:
                  (stock.gold + stock.silver
                    ? (stock.gold / (stock.gold + stock.silver)) * 100
                    : 0) + '%',
              }}
            />
          </div>
        </section>
      </div>
      <section className="card activity">
        <header className="section-head">
          <div>
            <h2>Recent transactions</h2>
            <p>Latest activity in your books</p>
          </div>
          <button
            className="button subtle"
            onClick={() => go('Transaction history')}
          >
            View history
          </button>
        </header>
        <Table
          columns={activityColumns}
          rows={d.activity}
          action={(r) => detail(str(r.id))}
        />
      </section>
      <div className="secondary-grid">
        <section className="card secondary">
          <header className="section-head">
            <div>
              <h2>Order deliveries</h2>
            </div>
            <Clock3 size={18} />
          </header>
          <Table
            rows={d.orders.slice(0, 5)}
            columns={[
              ['Customer', 'customer'],
              [
                'Due',
                'expected',
                (v, r) => (
                  <>
                    {date(v)}
                    {str(r.expected) < d.today && (
                      <span className="overdue">Overdue</span>
                    )}
                  </>
                ),
              ],
              ['Status', 'status', (v) => <Badge value={v} />],
            ]}
          />
        </section>
        <section className="card secondary">
          <header className="section-head">
            <div>
              <h2>Attention needed</h2>
            </div>
            <Banknote size={18} />
          </header>
          <div className="alert-list">
            <button onClick={() => go('Raw metal stock')}>
              <Coins size={17} />
              {data.lots.filter((r) => num(r.fine) < 10000).length} raw stock
              lots below 10 g
            </button>
            <button onClick={() => go('Receivables')}>
              <IndianRupee size={17} />
              {data.parties.filter((r) => num(r.money) > 0).length} parties with
              payments due
            </button>
            <button onClick={() => go('Manufacturing jobs')}>
              <Gem size={17} />
              {data.jobs.filter((r) => r.status === 'Open').length} karigar jobs
              with metal outstanding
            </button>
          </div>
        </section>
      </div>
    </>
  )
}
