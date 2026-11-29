import {
  StrictMode,
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useState,
  type FormEvent,
} from 'react'
import { createRoot } from 'react-dom/client'
import {
  Bell,
  BookOpen,
  CalendarDays,
  Check,
  ChevronDown,
  CircleHelp,
  Eye,
  EyeOff,
  Gem,
  Home,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  Search,
  ShieldCheck,
  WifiOff,
  X,
} from 'lucide-react'
import { MotionConfig } from 'framer-motion'
import '@fontsource-variable/inter'
import '@fontsource-variable/playfair-display'
import './style.css'
import {
  api,
  date,
  day,
  offset,
  str,
  type Snapshot,
  type Transaction,
} from './data'
import { Brand, Field, Modal, Select } from './components'
import { nav, shortcuts } from './navigation'
import type { EntryState } from './EntryForm'
const loadEntry = () => import('./EntryForm')
const Dashboard = lazy(() => import('./Dashboard'))
const Pages = lazy(() => import('./Pages'))
const EntryForm = lazy(loadEntry)
const TransactionDetail = lazy(() => import('./TransactionDetail'))
const shortcutExtras = [
  ...shortcuts,
  ['Receive from karigar', 'job-receive', Gem],
  ['Metal settlement', 'metal-settlement', Gem],
  ['Record expense', 'expense', BookOpen],
  ['Record income', 'income', BookOpen],
] as const
const tourSteps = [
  [
    'Dashboard',
    'Dashboard',
    'Check owner-entered rates, sales and book balances.',
  ],
  [
    'Jewellery inventory',
    'All jewellery',
    'Browse stock by metal, purity or SKU.',
  ],
  [
    'Sales billing',
    'Dashboard',
    'Start a sale and choose jewellery by SKU or barcode.',
  ],
  [
    'Old gold exchange',
    'Dashboard',
    'Record a separate acquisition and apply its credit on a sale.',
  ],
  [
    'Money and metal ledger',
    'Party ledger',
    'Open a party’s statement to review money, gold and silver independently.',
  ],
  [
    'Karigar management',
    'Manufacturing jobs',
    'Issue raw metal and reconcile finished jewellery, returns and approvals.',
  ],
  [
    'Customer orders',
    'Customer orders',
    'Track advances, status and expected deliveries.',
  ],
  [
    'Financial reports',
    'Financial reports',
    'Filter by date and export posted data.',
  ],
]
const slug = (s: string) => s.toLowerCase().replaceAll(' ', '-')
const routes: string[] = nav.flatMap((section) =>
  section.links.filter((link) => link.length === 2).map((link) => link[0]),
)
const route = () =>
  routes.find((label) => slug(label) === location.hash.slice(1)) || 'Dashboard'
function Loading() {
  return (
    <div className="loading-grid" aria-label="Loading">
      <div />
      <div />
      <div />
      <div />
    </div>
  )
}

function Login({
  demo,
  local,
  success,
}: {
  demo: boolean
  local: boolean
  success: () => void
}) {
  const [visible, setVisible] = useState(false)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [checking, setChecking] = useState(true)
  const [isSetup, setIsSetup] = useState(false)
  const [checkFailed, setCheckFailed] = useState(false)

  const checkSetup = useCallback(async () => {
    setChecking(true)
    setCheckFailed(false)
    setError('')

    try {
      const result = await api<{ required: boolean }>(
        'setup-status',
      )

      setIsSetup(result.required && !local)
    } catch (err) {
      setCheckFailed(true)
      setError((err as Error).message)
    } finally {
      setChecking(false)
    }
  }, [local])

  useEffect(() => {
    void checkSetup()
  }, [checkSetup])

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()

    if (busy || checking || checkFailed) return

    const fields = Object.fromEntries(
      new FormData(event.currentTarget),
    )

    setError('')

    if (isSetup) {
      const password = String(fields.password ?? '')
      const confirmPassword = String(
        fields.confirmPassword ?? '',
      )

      if (password.length < 8) {
        setError(
          'Password must contain at least 8 characters.',
        )
        return
      }

      if (password !== confirmPassword) {
        setError('Passwords do not match.')
        return
      }
    }

    setBusy(true)

    try {
      if (isSetup) {
        await api('setup', {
          username: fields.username,
          password: fields.password,
          confirmPassword: fields.confirmPassword,
          setupKey: fields.setupKey,
        })
      } else {
        await api('login', {
          username: fields.username,
          password: fields.password,
        })
      }

      setIsSetup(false)
      success()
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="login-page">
      <div className="login-visual">
        <div>
          <Brand />
          <h1>
            Elegance in every
            <br />
            transaction.
          </h1>
          <p>
            A dedicated workspace for the business
            behind every piece.
          </p>
        </div>
      </div>

      <main className="login-main">
        <Brand />

        {demo && (
          <span className="demo-badge">
            <i /> Demo Environment
          </span>
        )}

        <h2>
          {checking
            ? 'Welcome'
            : isSetup
              ? 'Create your account'
              : 'Welcome back'}
        </h2>

        <p>
          {checking
            ? 'Checking your workspace…'
            : isSetup
              ? 'Set up your secure owner account.'
              : 'Sign in to your jewellery workspace.'}
        </p>

        {checking ? (
          <Loading />
        ) : checkFailed ? (
          <>
            <p className="form-error" role="alert">
              {error}
            </p>

            <button
              className="button primary login-submit"
              onClick={() => void checkSetup()}
            >
              Retry
            </button>
          </>
        ) : (
          <form onSubmit={login}>
            <Field label="Username">
              <input
                required
                autoComplete="username"
                name="username"
                placeholder={
                  isSetup
                    ? 'Choose your username'
                    : 'Enter username'
                }
                defaultValue={local ? 'owner' : ''}
                minLength={isSetup ? 3 : 1}
                maxLength={isSetup ? 32 : 120}
                pattern={
                  isSetup
                    ? '[a-zA-Z0-9_.\\-]{3,32}'
                    : undefined
                }
                disabled={busy}
              />
            </Field>

            <Field label="Password">
              <div className="password-wrap">
                <input
                  required
                  autoComplete={
                    isSetup
                      ? 'new-password'
                      : 'current-password'
                  }
                  name="password"
                  type={visible ? 'text' : 'password'}
                  placeholder={
                    isSetup
                      ? 'Minimum 8 characters'
                      : 'Enter password'
                  }
                  minLength={isSetup ? 8 : 1}
                  maxLength={128}
                  disabled={busy}
                />

                <button
                  className="icon-button"
                  type="button"
                  aria-label={
                    visible
                      ? 'Hide password'
                      : 'Show password'
                  }
                  onClick={() => setVisible((v) => !v)}
                >
                  {visible ? (
                    <EyeOff size={18} />
                  ) : (
                    <Eye size={18} />
                  )}
                </button>
              </div>
            </Field>

            {isSetup && (
              <>
                <Field label="Confirm password">
                  <input
                    required
                    autoComplete="new-password"
                    name="confirmPassword"
                    type={visible ? 'text' : 'password'}
                    placeholder="Re-enter password"
                    minLength={8}
                    maxLength={128}
                    disabled={busy}
                  />
                </Field>

                <Field label="One-time setup key">
                  <input
                    required
                    autoComplete="off"
                    name="setupKey"
                    type="password"
                    placeholder="Enter your setup key"
                    maxLength={256}
                    disabled={busy}
                  />
                </Field>

                <p className="login-note">
                  Account creation is available only
                  during initial setup.
                </p>
              </>
            )}

            {error && (
              <p className="form-error" role="alert">
                {error}
              </p>
            )}

            <button
              className="button primary login-submit"
              disabled={busy}
            >
              {busy
                ? isSetup
                  ? 'Creating account…'
                  : 'Signing in…'
                : isSetup
                  ? 'Create account'
                  : 'Sign in'}
            </button>
          </form>
        )}

        {local && !isSetup && (
          <p className="login-note">
            Use the password generated by the local
            demo setup.
          </p>
        )}

        <div className="login-safe">
          <ShieldCheck size={17} />
          {isSetup ? 'Secure owner setup' : 'Owner access'}
        </div>
      </main>
    </div>
  )
}

function App() {
  const [env, setEnv] = useState({ demo: false, local: false }),
    [authenticated, setAuthenticated] = useState<boolean>(),
    [initialError, setInitialError] = useState('')
  const [data, setData] = useState<Snapshot>(),
    [error, setError] = useState('')
  const [page, setPage] = useState(route),
    [collapsed, setCollapsed] = useState(false),
    [mobileMore, setMobileMore] = useState(false)
  const [expanded, setExpanded] = useState<string[]>([
    'Overview',
    'Transactions',
    'Inventory',
    'Business operations',
    'Accounts',
  ])
  const [sheet, setSheet] = useState(false),
    [entry, setEntry] = useState<EntryState>(),
    [record, setRecord] = useState<Transaction>(),
    [detailLoading, setDetailLoading] = useState(false)
  const [from, setFrom] = useState(offset(-180)),
    [to, setTo] = useState(day()),
    [period, setPeriod] = useState('Last 6 months'),
    [dateOpen, setDateOpen] = useState(false)
  const [toast, setToast] = useState(''),
    [toastError, setToastError] = useState(false),
    [profile, setProfile] = useState(false),
    [alerts, setAlerts] = useState(false)
  const [stockQuery, setStockQuery] = useState('')
  const [search, setSearch] = useState(''),
    [searchOpen, setSearchOpen] = useState(false),
    [tour, setTour] = useState<number>(),
    [online, setOnline] = useState(navigator.onLine)
  const notify = useCallback((message: string, isError = false) => {
    setToast(message)
    setToastError(isError)
  }, [])
  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(''), 4200)
    return () => clearTimeout(timer)
  }, [toast])
  useEffect(() => {
    const ctrl = () => setOnline(navigator.onLine),
      hash = () => setPage(route())
    addEventListener('online', ctrl)
    addEventListener('offline', ctrl)
    addEventListener('hashchange', hash)
    return () => {
      removeEventListener('online', ctrl)
      removeEventListener('offline', ctrl)
      removeEventListener('hashchange', hash)
    }
  }, [])
  useEffect(() => {
    let live = true
    api<{ demo: boolean; local: boolean }>('environment')
      .then((result) => {
        if (live) setEnv(result)
      })
      .catch((e) => {
        if (live) setInitialError(e.message)
      })
    api('session')
      .then(() => {
        if (live) setAuthenticated(true)
      })
      .catch(() => {
        if (live) setAuthenticated(false)
      })
    return () => {
      live = false
    }
  }, [])
  const refresh = useCallback(async () => {
    setError('')
    try {
      setData(await api<Snapshot>('snapshot?from=' + from + '&to=' + to))
    } catch (e) {
      const text = (e as Error).message
      setError(text)
      if (text === 'Please sign in.') setAuthenticated(false)
    }
  }, [from, to])
  useEffect(() => {
    if (authenticated && from && to && from <= to) void refresh()
  }, [authenticated, from, to, refresh])
  function go(value: string) {
    setStockQuery('')
    setPage(value)
    location.hash = slug(value)
    setMobileMore(false)
    setProfile(false)
    setAlerts(false)
    setSearchOpen(false)
    window.scrollTo(0, 0)
  }
  function open(next: EntryState) {
    setEntry(next)
    setSheet(false)
    setMobileMore(false)
    void loadEntry()
  }
  async function detail(id: string) {
    setDetailLoading(true)
    try {
      setRecord(await api<Transaction>('transactions/' + id))
    } catch (e) {
      notify((e as Error).message, true)
    } finally {
      setDetailLoading(false)
    }
  }
  const sessionLogout = async () => {
    try {
      await api('logout', {})
      setData(undefined)
      setAuthenticated(false)
      setProfile(false)
      setMobileMore(false)
      go('Dashboard')
    } catch (e) {
      notify((e as Error).message, true)
    }
  }
  function changePeriod(value: string) {
    setPeriod(value)
    if (value === 'Custom range') {
      setDateOpen(true)
      return
    }
    setDateOpen(false)
    setTo(day())
    setFrom(
      value === 'Today'
        ? day()
        : value === 'This month'
          ? day().slice(0, 7) + '-01'
          : value === 'Last 30 days'
            ? offset(-29)
            : offset(-180),
    )
  }
  const searchItems =
    data?.items
      .filter((row) =>
        [row.sku, row.name, row.barcode].some((v) =>
          str(v).toLowerCase().includes(search.toLowerCase()),
        ),
      )
      .slice(0, 4) || []
  const searchTransactions =
    data?.history
      .filter((row) =>
        [row.reference, row.description, row.party].some((v) =>
          str(v).toLowerCase().includes(search.toLowerCase()),
        ),
      )
      .slice(0, 4) || []
  const sidebar = (
    <>
      <div className="sidebar-brand">
        <Brand compact={collapsed && !mobileMore} />
      </div>
      <div className="sidebar-links">
        {nav.map(({ group, links }) => (
          <section key={group}>
            <button
              className="nav-group-label"
              title={group}
              onClick={() =>
                setExpanded((values) =>
                  values.includes(group)
                    ? values.filter((v) => v !== group)
                    : [...values, group],
                )
              }
            >
              <span>{group}</span>
              <ChevronDown
                size={13}
                className={expanded.includes(group) ? '' : 'closed'}
              />
            </button>
            {(expanded.includes(group) || (collapsed && !mobileMore)) &&
              links.map(([label, Icon, kind]) => (
                <button
                  className={'nav-link ' + (page === label ? 'active' : '')}
                  key={label}
                  title={label}
                  onClick={() => (kind ? open({ kind }) : go(label))}
                >
                  <Icon size={17} />
                  <span>{label}</span>
                </button>
              ))}
          </section>
        ))}
      </div>
      <div className="sidebar-footer">
        <button
          className="nav-link"
          onClick={() => {
            setTour(0)
            go(tourSteps[0][1])
          }}
          title="Guided tour"
        >
          <CircleHelp size={18} />
          <span>Guided tour</span>
        </button>
        <button className="nav-link" onClick={sessionLogout} title="Logout">
          <LogOut size={17} />
          <span>Logout</span>
        </button>
        <div className="sidebar-bottom">
          <span>Elegance in every transaction.</span>
          <button
            className="icon-button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((v) => !v)}
          >
            {collapsed ? (
              <PanelLeftOpen size={17} />
            ) : (
              <PanelLeftClose size={17} />
            )}
          </button>
        </div>
      </div>
    </>
  )
  if (authenticated === undefined)
    return (
      <main className="initial-loading">
        <Brand />
        <Loading />
      </main>
    )
  if (!authenticated)
    return (
      <>
        {initialError && <div className="offline-banner">{initialError}</div>}
        <Login {...env} success={() => setAuthenticated(true)} />
      </>
    )
  return (
    <div className={'app ' + (collapsed ? 'collapsed' : '')}>
      <aside className="sidebar">{sidebar}</aside>
      <div className="workspace">
        <header className="topbar">
          <div className="crumb">
            <button
              className="icon-button mobile-menu"
              aria-label="Open menu"
              onClick={() => setMobileMore(true)}
            >
              <Menu size={21} />
            </button>
            <span>
              {nav.find((section) =>
                section.links.some(([name]) => name === page),
              )?.group || 'Overview'}
            </span>
            <b>/</b>
            <strong>{page}</strong>
          </div>
          <div className="top-actions">
            <div className={'global-search ' + (searchOpen ? 'searching' : '')}>
              <label>
                <Search size={17} />
                <input
                  aria-label="Global search"
                  placeholder="Search anything…"
                  value={search}
                  onFocus={() => setSearchOpen(true)}
                  onChange={(e) => {
                    setSearch(e.target.value)
                    setSearchOpen(true)
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') setSearchOpen(false)
                  }}
                />
              </label>
              {searchOpen && search.trim() && (
                <div className="popover search-pop">
                  <button
                    className="icon-button close-pop"
                    aria-label="Close search"
                    onClick={() => setSearchOpen(false)}
                  >
                    <X size={15} />
                  </button>
                  {searchItems.length + searchTransactions.length === 0 && (
                    <p>No matching stock or transactions.</p>
                  )}
                  {searchItems.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        go('All jewellery')
                        setStockQuery(str(r.sku))
                        setSearch('')
                      }}
                    >
                      <Gem size={16} />
                      {r.sku} · {r.name}
                    </button>
                  ))}
                  {searchTransactions.map((r) => (
                    <button
                      key={r.id}
                      onClick={() => {
                        setSearchOpen(false)
                        setSearch('')
                        detail(str(r.id))
                      }}
                    >
                      <BookOpen size={16} />
                      {r.reference} · {r.description}
                    </button>
                  ))}
                </div>
              )}
            </div>
            {env.demo && (
              <span className="demo-badge">
                <i /> Demo Environment
              </span>
            )}
            <div className="popover-anchor">
              <button
                className="icon-button bell"
                aria-label="Notifications"
                aria-expanded={alerts}
                onClick={() => {
                  setAlerts((v) => !v)
                  setProfile(false)
                }}
              >
                <Bell size={19} />
                {Boolean(data?.dash.orders.length) && <i />}
              </button>
              {alerts && (
                <div className="popover">
                  <h3>Notifications</h3>
                  {data?.dash.orders.slice(0, 4).map((r) => (
                    <button key={r.id} onClick={() => go('Customer orders')}>
                      <CalendarDays size={15} />
                      {r.customer} · {date(r.expected)}
                    </button>
                  ))}
                  {!data?.dash.orders.length && <p>No upcoming deliveries.</p>}
                </div>
              )}
            </div>
            <div className="popover-anchor">
              <button
                className="profile-button"
                aria-label="Owner profile"
                aria-expanded={profile}
                onClick={() => {
                  setProfile((v) => !v)
                  setAlerts(false)
                }}
              >
                <span>{(data?.settings.owner || 'Soni').slice(0, 1)}</span>
                <div>
                  <strong>{data?.settings.owner || 'Owner'}</strong>
                  <small>Owner</small>
                </div>
                <ChevronDown size={14} />
              </button>
              {profile && (
                <div className="popover">
                  <button onClick={() => go('Business settings')}>
                    Business settings
                  </button>
                  <button onClick={sessionLogout}>
                    <LogOut size={16} /> Logout
                  </button>
                </div>
              )}
            </div>
          </div>
        </header>
        {!online && (
          <div className="offline-banner">
            <WifiOff size={16} /> Internet connection required to post entries.
          </div>
        )}
        <main className="main-content">
          <div className="context">
            <span>
              <CalendarDays size={15} />
              {new Date(day() + 'T12:00:00Z').toLocaleDateString('en-IN', {
                weekday: 'long',
                day: 'numeric',
                month: 'long',
                year: 'numeric',
                timeZone: 'Asia/Kolkata',
              })}
            </span>
            <div className="popover-anchor">
              <Select
                aria-label="Date range"
                value={period}
                onChange={(e) => changePeriod(e.target.value)}
              >
                <option>Last 6 months</option>
                <option>Last 30 days</option>
                <option>This month</option>
                <option>Today</option>
                <option>Custom range</option>
              </Select>
              {dateOpen && (
                <form
                  className="popover date-pop"
                  onSubmit={(event) => {
                    event.preventDefault()
                    const range = new FormData(event.currentTarget)
                    const start = str(range.get('from')),
                      end = str(range.get('to'))
                    if (start > end) {
                      notify(
                        'Choose an end date on or after the start date',
                        true,
                      )
                      return
                    }
                    setFrom(start)
                    setTo(end)
                    setDateOpen(false)
                  }}
                >
                  <Field label="From">
                    <input
                      name="from"
                      required
                      defaultValue={from}
                      type="date"
                    />
                  </Field>
                  <Field label="To">
                    <input name="to" required defaultValue={to} type="date" />
                  </Field>
                  <button className="button primary">Apply dates</button>
                </form>
              )}
            </div>
          </div>
          {error && (
            <div className="form-error" role="alert">
              {error}{' '}
              <button className="text-button" onClick={refresh}>
                Retry
              </button>
            </div>
          )}
          <Suspense fallback={<Loading />}>
            {data ? (
              page === 'Dashboard' ? (
                <Dashboard
                  data={data}
                  go={go}
                  open={(kind) => open({ kind })}
                  detail={detail}
                />
              ) : (
                <Pages
                  key={page + from + to + stockQuery}
                  initialSearch={page === 'All jewellery' ? stockQuery : ''}
                  page={page}
                  data={data}
                  open={open}
                  detail={detail}
                  refresh={refresh}
                  notice={notify}
                  demo={env.demo}
                  from={from}
                  to={to}
                />
              )
            ) : (
              !error && <Loading />
            )}
          </Suspense>
          <footer className="page-footer">
            <span>Soni Jewel's ERP</span>
            <span>India · INR · IST</span>
          </footer>
        </main>
      </div>
      <nav className="bottom-nav" aria-label="Mobile navigation">
        <button onClick={() => go('Dashboard')}>
          <Home size={20} />
          Home
        </button>
        <button onClick={() => go('All jewellery')}>
          <Gem size={20} />
          Stock
        </button>
        <button className="mobile-create" onClick={() => setSheet(true)}>
          <span>
            <Plus size={22} />
          </span>
          New Entry
        </button>
        <button onClick={() => go('Party ledger')}>
          <BookOpen size={20} />
          Ledger
        </button>
        <button onClick={() => setMobileMore(true)}>
          <Menu size={20} />
          More
        </button>
      </nav>
      {mobileMore && (
        <Modal title="Navigation" close={() => setMobileMore(false)}>
          <nav className="mobile-sidebar">{sidebar}</nav>
        </Modal>
      )}
      {sheet && (
        <Modal title="New entry" close={() => setSheet(false)}>
          <div className="quick-grid sheet-grid">
            {shortcutExtras.map(([label, kind, Icon]) => (
              <button key={kind} onClick={() => open({ kind })}>
                <span>
                  <Icon size={18} />
                </span>
                {label}
              </button>
            ))}
          </div>
        </Modal>
      )}
      {entry && data && (
        <Suspense
          fallback={
            <Modal title="Loading entry" close={() => setEntry(undefined)}>
              <Loading />
            </Modal>
          }
        >
          <EntryModal
            entry={entry}
            data={data}
            close={() => setEntry(undefined)}
            draftSaved={() => {
              setEntry(undefined)
              notify('Draft saved')
              void refresh()
            }}
            posted={(id) => {
              const sale = entry.kind === 'sale'
              setEntry(undefined)
              notify('Entry posted')
              void refresh()
              if (sale) void detail(id)
            }}
          />
        </Suspense>
      )}
      {detailLoading && (
        <Modal
          title="Loading transaction"
          close={() => setDetailLoading(false)}
        >
          <Loading />
        </Modal>
      )}
      {record && (
        <Modal title={record.reference} close={() => setRecord(undefined)} wide>
          <Suspense fallback={<Loading />}>
            <TransactionDetail
              record={record}
              demo={env.demo}
              refresh={refresh}
              notice={notify}
              close={() => setRecord(undefined)}
              replace={open}
            />
          </Suspense>
        </Modal>
      )}
      {tour !== undefined && (
        <Modal title={tourSteps[tour][0]} close={() => setTour(undefined)}>
          <p>{tourSteps[tour][2]}</p>
          <footer className="modal-actions">
            <button
              className="button subtle"
              onClick={() => setTour(undefined)}
            >
              Skip tour
            </button>
            <button
              className="button primary"
              onClick={() => {
                const next = tour + 1
                if (next === tourSteps.length) {
                  setTour(undefined)
                  return
                }
                setTour(next)
                go(tourSteps[next][1])
              }}
            >
              {tour === tourSteps.length - 1 ? 'Finish' : 'Next'}
            </button>
          </footer>
        </Modal>
      )}
      {toast && (
        <div
          className={'toast ' + (toastError ? 'toast-error' : '')}
          role="status"
        >
          {toastError ? <X size={17} /> : <Check size={17} />}
          <span>{toast}</span>
          <button
            className="icon-button"
            aria-label="Dismiss message"
            onClick={() => setToast('')}
          >
            <X size={15} />
          </button>
        </div>
      )}
    </div>
  )
}
function EntryModal({
  entry,
  data,
  close,
  posted,
  draftSaved,
}: {
  entry: EntryState
  data: Snapshot
  close: () => void
  posted: (id: string) => void
  draftSaved: () => void
}) {
  const [heading, setHeading] = useState(entry.kind.replaceAll('-', ' '))
  useEffect(() => {
    void loadEntry().then((module) => setHeading(module.entryTitle(entry.kind)))
  }, [entry.kind])
  return (
    <Modal title={heading} close={close} wide>
      <EntryForm
        entry={entry}
        data={data}
        save={posted}
        draftSaved={draftSaved}
        cancel={close}
      />
    </Modal>
  )
}
createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user">
      <App />
    </MotionConfig>
  </StrictMode>,
)
if (import.meta.env.PROD && 'serviceWorker' in navigator)
  void navigator.serviceWorker.register('/sw.js').catch(() => {})
