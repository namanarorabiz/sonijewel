import { all, DAY, metalSide, settings } from './engine'
export async function overview(db: D1Database, from: string, to: string) {
  const today = DAY(),
    month = today.slice(0, 7) + '-01'
  const [
    daily,
    period,
    balances,
    inventory,
    raw,
    wip,
    chart,
    categories,
    methods,
    expenses,
    activity,
    orders,
    rates,
    outstanding,
  ] = await Promise.all([
    all(
      db,
      `SELECT COALESCE(SUM(CASE WHEN t.type='sale' AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) THEN amount ELSE 0 END),0) sales, COALESCE(SUM(CASE WHEN t.type='purchase' AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) THEN amount ELSE 0 END),0) purchases FROM transactions t WHERE date=?`,
      today,
    ),
    all(
      db,
      `SELECT j.account,SUM(CASE WHEN t.date>=? AND t.date<=? THEN j.amount ELSE 0 END) amount,SUM(CASE WHEN t.date>=? AND t.date<=? THEN j.amount ELSE 0 END) month FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id GROUP BY j.account`,
      from,
      to,
      month,
      today,
    ),
    all(
      db,
      'SELECT account,SUM(amount) amount FROM journal_lines GROUP BY account',
    ),
    all(
      db,
      "SELECT metal,COUNT(*) count,SUM(fine) fine,SUM(cost) cost FROM jewellery WHERE status IN ('Available','Reserved','Under repair','With karigar','Returned') GROUP BY metal",
    ),
    all(
      db,
      'SELECT metal,SUM(fine) fine,SUM(cost) cost FROM raw_stock GROUP BY metal',
    ),
    all(
      db,
      "SELECT metal,SUM(fine) fine,SUM(cost) cost FROM jobs WHERE status='Open' GROUP BY metal",
    ),
    all(
      db,
      `SELECT substr(t.date,1,7) month, SUM(CASE WHEN j.account='sales' THEN -j.amount ELSE 0 END) sales,
      SUM(CASE WHEN j.account IN ('raw','finished') AND (t.type='purchase' OR (t.type='reversal' AND (SELECT type FROM transactions WHERE id=t.reverses)='purchase')) THEN j.amount ELSE 0 END) purchases,
      SUM(CASE WHEN j.account IN ('sales','income','cogs','expense','adjust') THEN -j.amount ELSE 0 END) profit
      FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id WHERE t.date BETWEEN ? AND ? GROUP BY substr(t.date,1,7) ORDER BY month`,
      from,
      to,
    ),
    all(
      db,
      `SELECT json_extract(i.value,'$.category') name,SUM(json_extract(i.value,'$.metalValue')+json_extract(i.value,'$.labour')) amount FROM transactions t,json_each(t.data,'$.items') i WHERE t.type='sale' AND t.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) GROUP BY 1 ORDER BY 2 DESC`,
      from,
      to,
    ),
    all(
      db,
      `SELECT j.account name,SUM(j.amount) amount FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id WHERE t.type IN ('sale','receipt') AND j.account IN ('cash','bank','upi','card') AND t.date BETWEEN ? AND ? AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) GROUP BY j.account`,
      from,
      to,
    ),
    all(
      db,
      `SELECT t.description name,SUM(j.amount) amount FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id WHERE j.account='expense' AND t.date BETWEEN ? AND ? GROUP BY t.description HAVING SUM(j.amount)>0 ORDER BY 2 DESC`,
      from,
      to,
    ),
    transactions(db, '2000-01-01', '9999-12-31', 8),
    all(
      db,
      "SELECT o.id,o.name,o.expected,o.status,p.name customer FROM orders o JOIN parties p ON p.id=o.party_id WHERE o.status NOT IN ('Cancelled','Delivered','Reversed') ORDER BY expected",
    ),
    all(
      db,
      'SELECT * FROM rates WHERE effective_at<=? ORDER BY effective_at DESC LIMIT 1',
      new Date().toISOString(),
    ),
    all(
      db,
      `SELECT COALESCE(SUM(CASE WHEN balance>0 THEN balance ELSE 0 END),0) receivables,COALESCE(SUM(CASE WHEN balance<0 THEN -balance ELSE 0 END),0) payables FROM (SELECT SUM(amount) balance FROM journal_lines WHERE account IN ('ar','ap','advance') GROUP BY party_id,account)`,
    ),
  ])
  return {
    today,
    daily: daily[0],
    period,
    balances,
    inventory,
    raw,
    wip,
    chart,
    categories,
    methods,
    expenses,
    activity,
    orders,
    rate: rates[0],
    outstanding: outstanding[0],
  }
}
export function transactions(
  db: D1Database,
  from: string,
  to: string,
  limit = 500,
) {
  return all(
    db,
    `SELECT t.id,t.reference,t.type,t.date,t.party_id,t.description,t.amount,t.method,t.reverses,t.posted_at,p.name party,
    CASE WHEN t.reverses IS NOT NULL THEN 'Reversal' WHEN EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=t.id) THEN 'Reversed' ELSE 'Posted' END status,
    COALESCE(json_extract(t.data,'$.fine'),json_extract(t.data,'$.metalDue'),0) fine,
    COALESCE(json_extract(t.data,'$.credit'),0) credit,
    EXISTS(SELECT 1 FROM transactions s WHERE s.type='sale' AND json_extract(s.data,'$.exchange')=t.id AND NOT EXISTS(SELECT 1 FROM transactions r WHERE r.reverses=s.id)) applied
    FROM transactions t LEFT JOIN parties p ON p.id=t.party_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date DESC,t.rowid DESC LIMIT ?`,
    from,
    to,
    limit,
  )
}
export async function partyLedger(db: D1Database, from: string, to: string) {
  return all(
    db,
    `WITH money_lines AS (
    SELECT j.party_id,j.account,j.amount,t.date FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id WHERE j.account IN ('ar','ap','advance') AND t.date<=?
  ), metal_positions AS (
    SELECT m.party_id,m.metal,m.fine,m.account,t.date,(${metalSide}) direction
    FROM metal_lines m JOIN transactions t ON t.id=m.transaction_id LEFT JOIN transactions original ON original.id=t.reverses
    WHERE m.account IN ('party','wip','order-party') AND t.date<=?
  )
  SELECT p.name,p.type,p.id,p.phone,p.email,p.address,p.gstin,p.notes,
    COALESCE((SELECT SUM(amount) FROM money_lines WHERE party_id=p.id),0) money,
    COALESCE((SELECT SUM(amount) FROM money_lines WHERE party_id=p.id AND account='ar'),0) money_receivable,
    -COALESCE((SELECT SUM(amount) FROM money_lines WHERE party_id=p.id AND account IN ('ap','advance')),0) money_payable,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Gold'),0) gold,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Silver'),0) silver,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Gold' AND ((direction='receive' AND account='party') OR account='wip')),0) gold_receivable,
    -COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Gold' AND ((direction='pay' AND account='party') OR account='order-party')),0) gold_payable,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Silver' AND ((direction='receive' AND account='party') OR account='wip')),0) silver_receivable,
    -COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND metal='Silver' AND ((direction='pay' AND account='party') OR account='order-party')),0) silver_payable,
    COALESCE((SELECT SUM(amount) FROM money_lines WHERE party_id=p.id AND date<?),0) opening,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND date<? AND metal='Gold'),0) gold_opening,
    COALESCE((SELECT SUM(fine) FROM metal_positions WHERE party_id=p.id AND date<? AND metal='Silver'),0) silver_opening
    FROM parties p ORDER BY p.name`,
    to,
    to,
    from,
    from,
    from,
  )
}


export async function gstReport(
  db: D1Database,
  from: string,
  to: string,
  options: {
    limit?: number
    offset?: number
    type?: 'sale' | 'purchase'
    taxMode?: 'GST' | 'Non-GST' | 'Historical'
    search?: string
  } = { limit: 500 },
) {

  const source = `
    WITH tax_source AS (
      SELECT
        t.id,
        t.reference,
        t.date,
        t.description,
        t.rowid AS seq,
        t.amount AS amount,
        p.name AS party,
        COALESCE(o.type, t.type) AS type,
        COALESCE(o.data, t.data) AS source_data,

        CASE
          WHEN t.type = 'reversal' THEN -1
          ELSE 1
        END AS direction,

        CASE
          WHEN t.type = 'reversal' THEN 'Reversal'
          WHEN EXISTS(
            SELECT 1 FROM transactions r
            WHERE r.reverses = t.id
          ) THEN 'Reversed'
          ELSE 'Posted'
        END AS status

      FROM transactions t

      LEFT JOIN transactions o
        ON o.id = t.reverses

      LEFT JOIN parties p
        ON p.id = t.party_id

      WHERE t.date BETWEEN ? AND ?

      AND COALESCE(o.type, t.type)
        IN ('sale', 'purchase')
    ),

    tax_rows AS (
      SELECT
        id,
        reference,
        date,
        description,
        party,
        type,
        status,
        seq,
        direction,
        amount,

        CASE
          WHEN json_extract(
            source_data, '$.taxMode'
          ) = 'gst' THEN 'GST'

          WHEN json_extract(
            source_data, '$.taxMode'
          ) = 'non-gst' THEN 'Non-GST'

          ELSE 'Historical'
        END AS tax_mode,

        json_extract(
          source_data, '$.taxReason'
        ) AS tax_reason,

        json_extract(
          source_data, '$.gstRateBps'
        ) AS gst_rate_bps,

        json_extract(
          source_data, '$.supply'
        ) AS supply,

        json_extract(
          source_data, '$.supplierState'
        ) AS supplier_state,

        json_extract(
          source_data, '$.invoice'
        ) AS supplier_invoice,

        direction * COALESCE(
          json_extract(
            source_data, '$.taxable'
          ),

          CASE
            WHEN type = 'purchase'
              THEN json_extract(
                source_data, '$.cost'
              )
          END
        ) AS taxable,

        direction * json_extract(
          source_data, '$.taxes.cgst'
        ) AS cgst,

        direction * json_extract(
          source_data, '$.taxes.sgst'
        ) AS sgst,

        direction * json_extract(
          source_data, '$.taxes.igst'
        ) AS igst,

        direction * COALESCE(
          json_extract(
            source_data, '$.taxes.total'
          ),
          json_extract(
            source_data, '$.tax'
          )
        ) AS total_tax,

        CASE
          WHEN type = 'purchase'
            THEN direction * COALESCE(
              json_extract(
                source_data, '$.inputTax'
              ),
              json_extract(
                source_data, '$.tax'
              )
            )
          ELSE 0
        END AS input_tax

      FROM tax_source
    )
  `

  
  const conditions: string[] = []
  const params: string[] = []

  if (options.type) {
    conditions.push('type = ?')
    params.push(options.type)
  }

  if (options.taxMode) {
    conditions.push('tax_mode = ?')
    params.push(options.taxMode)
  }

  const search = options.search?.trim().toLowerCase()

  if (search) {
    conditions.push(`
      instr(
        lower(
          COALESCE(reference, '') || ' ' ||
          COALESCE(party, '') || ' ' ||
          COALESCE(description, '') || ' ' ||
          COALESCE(supplier_invoice, '') || ' ' ||
          COALESCE(tax_mode, '') || ' ' ||
          COALESCE(tax_reason, '') || ' ' ||
          COALESCE(date, '') || ' ' ||
          COALESCE(status, '')
        ),
        ?
      ) > 0
    `)

    params.push(search)
  }

  const where = conditions.length
    ? 'WHERE ' + conditions.join(' AND ')
    : ''

  const limit = Math.min(
    500,
    Math.max(
      1,
      Math.trunc(options.limit ?? 25),
    ),
  )

  const offset = Math.max(
    0,
    Math.trunc(options.offset ?? 0),
  )

  const [rows, totals] = await Promise.all([
    all(
      db,
      source + `
        SELECT *
        FROM tax_rows
        ${where}
        ORDER BY date DESC, seq DESC
        LIMIT ? OFFSET ?
      `,
      from,
      to,
      ...params,
      limit,
      offset,
    ),


    all<{
      type: string
      tax_mode: string
      entry_count: number
      net_count: number
      taxable: number
      cgst: number
      sgst: number
      igst: number
      total_tax: number
      input_tax: number
      amount: number
      incomplete: number
    }>(
      db,
      source + `
        SELECT
          type,
          tax_mode,

          COUNT(*) AS entry_count,

          SUM(direction) AS net_count,

          COALESCE(
            SUM(taxable), 0
          ) AS taxable,

          COALESCE(
            SUM(cgst), 0
          ) AS cgst,

          COALESCE(
            SUM(sgst), 0
          ) AS sgst,

          COALESCE(
            SUM(igst), 0
          ) AS igst,

          COALESCE(
            SUM(total_tax), 0
          ) AS total_tax,

          COALESCE(
            SUM(input_tax), 0
          ) AS input_tax,

          COALESCE(
            SUM(amount), 0
          ) AS amount,

          SUM(
            CASE
              WHEN taxable IS NULL
                OR total_tax IS NULL
                OR (
                  total_tax <> 0 AND (
                    cgst IS NULL
                    OR sgst IS NULL
                    OR igst IS NULL
                  )
                )
                OR (
                  type = 'purchase'
                  AND input_tax IS NULL
                )
              THEN 1
              ELSE 0
            END
          ) AS incomplete

                FROM tax_rows

        ${where}

        GROUP BY type, tax_mode

        ORDER BY type, tax_mode
      `,
      from,
      to,
      ...params,
    ),
  ])

  const totalCount = totals.reduce(
    (sum, row) => sum + row.entry_count,
    0,
  )

  return {
    from,
    to,
    rows,
    totals,
    totalCount,
        limit,
    offset,
    hasMore: offset + rows.length < totalCount,
    truncated: totalCount > rows.length,
  }
}

export async function snapshot(
  db: D1Database,
  from: string,
  to: string,
) {

  const [
    dash,
    items,
    lots,
    parties,
    jobs,
    orders,
    history,
    rates,
    accounts,
    cfg,
    audit,
    backups,
    books,
    metalbook,
    drafts,
  ] = await Promise.all([
    overview(db, from, to),
    all(
      db,
      "SELECT i.*,p.name supplier FROM jewellery i LEFT JOIN parties p ON p.id=i.supplier_id WHERE i.status<>'Reversed' ORDER BY i.rowid DESC LIMIT 1000",
    ),
    all(
      db,
      'SELECT * FROM raw_stock WHERE fine>0 ORDER BY metal,purity DESC,grade',
    ),
    partyLedger(db, from, to),
    all(
      db,
      "SELECT j.*,p.name karigar FROM jobs j JOIN parties p ON p.id=j.party_id WHERE j.status<>'Reversed' ORDER BY j.rowid DESC LIMIT 500",
    ),
    all(
      db,
      "SELECT o.*,p.name customer FROM orders o JOIN parties p ON p.id=o.party_id WHERE o.status<>'Reversed' ORDER BY o.rowid DESC LIMIT 500",
    ),
    transactions(db, from, to),
    all(db, 'SELECT * FROM rates ORDER BY effective_at DESC LIMIT 100'),
    all(
      db,
      `SELECT a.*,COALESCE(SUM(CASE WHEN t.date BETWEEN ? AND ? THEN j.amount ELSE 0 END),0) amount, COALESCE(SUM(CASE WHEN t.date<? THEN j.amount ELSE 0 END),0) opening, COALESCE(SUM(CASE WHEN t.date<=? THEN j.amount ELSE 0 END),0) closing FROM accounts a LEFT JOIN journal_lines j ON j.account=a.code LEFT JOIN transactions t ON t.id=j.transaction_id GROUP BY a.code`,
      from,
      to,
      from,
      to,
    ),
    settings(db),
    all(
      db,
      'SELECT * FROM audit WHERE substr(created_at,1,10) BETWEEN ? AND ? ORDER BY id DESC LIMIT 500',
      from,
      to,
    ),
    all(db, 'SELECT * FROM backups ORDER BY created_at DESC LIMIT 100'),
    all(
      db,
      `WITH journals AS (
      SELECT t.id,t.date,t.reference,t.description,t.rowid seq,j.account,SUM(j.amount) amount FROM journal_lines j JOIN transactions t ON t.id=j.transaction_id WHERE t.date<=? GROUP BY t.id,j.account
    ), running AS (SELECT *,SUM(amount) OVER (PARTITION BY account ORDER BY date,seq) balance FROM journals)
    SELECT id,date,reference,description,account,amount,balance FROM running WHERE date>=? ORDER BY date DESC,seq DESC LIMIT 2000`,
      to,
      from,
    ),
    all(
      db,
      `SELECT t.date,t.reference,t.description,m.metal,m.account,p.name party,m.fine FROM metal_lines m JOIN transactions t ON t.id=m.transaction_id LEFT JOIN parties p ON p.id=m.party_id WHERE t.date BETWEEN ? AND ? ORDER BY t.date DESC,m.id DESC LIMIT 2000`,
      from,
      to,
    ),
    all(
      db,
      `SELECT d.id,d.type,d.date,p.name party,'Draft' status,'Work in progress' description, 'Draft' reference FROM drafts d LEFT JOIN parties p ON p.id=d.party_id WHERE d.date BETWEEN ? AND ? ORDER BY d.updated_at DESC LIMIT 250`,
      from,
      to,
    ),
  ])
  return {
    dash,
    items,
    lots,
    parties,
    jobs,
    orders,
    history,
    rates,
    accounts,
    settings: cfg,
    audit,
    backups,
    books,
        metalbook,
    drafts,
    taxReport: await gstReport(db, from, to),
  }
}

export const registerKinds = [
  'history',
  'daily',
  'sales',
  'purchases',
  'receipts',
  'payments',
  'exchange',
  'expenses',
  'cash',
  'bank',
  'tax',
  'metal',
  'audit',
  'daily-sales',
  'monthly-sales',
] as const

export type RegisterKind =
  (typeof registerKinds)[number]

export async function accountingRegister(
  db: D1Database,
  from: string,
  to: string,
  options: {
    kind: RegisterKind
    limit?: number
    offset?: number
    search?: string
    type?: string
  },
) {
  const kind = options.kind

  const limit = Math.min(
    500,
    Math.max(
      1,
      Math.trunc(options.limit ?? 25),
    ),
  )

  const offset = Math.max(
    0,
    Math.trunc(options.offset ?? 0),
  )

  let source = ''
  let order = ''
  let searchKeys: string[] = []

  const args: (string | number)[] = []

  if (
    kind === 'cash' ||
    kind === 'bank' ||
    kind === 'tax'
  ) {
    const accounts =
      kind === 'cash'
        ? ['cash']
        : kind === 'bank'
          ? ['bank', 'upi', 'card']
          : [
              'cgst',
              'sgst',
              'igst',
              'gstinput',
            ]

    source = `
      WITH journals AS (
        SELECT
          t.id,
          t.date,
          t.reference,
          t.description,
          t.rowid AS seq,
          j.account,
          SUM(j.amount) AS amount

        FROM journal_lines j

        JOIN transactions t
          ON t.id = j.transaction_id

        WHERE t.date <= ?

        AND j.account IN (
          ${accounts.map(() => '?').join(',')}
        )

        GROUP BY t.id, j.account
      ),

      running AS (
        SELECT *,
          SUM(amount) OVER (
            PARTITION BY account
            ORDER BY date, seq
          ) AS balance

        FROM journals
      )

      SELECT *
      FROM running
      WHERE date >= ?
    `

    args.push(
      to,
      ...accounts,
      from,
    )

    order =
      'date DESC, seq DESC, account ASC'

    searchKeys = [
      'reference',
      'description',
      'account',
      'date',
      'amount',
      'balance',
    ]

  } else if (kind === 'metal') {
    source = `
      SELECT
        t.id,
        t.date,
        t.reference,
        t.description,
        m.id AS seq,
        m.metal,
        m.account,
        p.name AS party,
        m.fine

      FROM metal_lines m

      JOIN transactions t
        ON t.id = m.transaction_id

      LEFT JOIN parties p
        ON p.id = m.party_id

      WHERE t.date BETWEEN ? AND ?
    `

    args.push(from, to)

    order = 'date DESC, seq DESC'

    searchKeys = [
      'reference',
      'description',
      'metal',
      'account',
      'party',
      'date',
      'fine',
    ]

  } else if (kind === 'audit') {
    source = `
      SELECT *
      FROM audit
      WHERE substr(created_at, 1, 10)
        BETWEEN ? AND ?
    `

    args.push(from, to)

    order = 'id DESC'

    searchKeys = [
      'action',
      'entity',
      'created_at',
    ]

  } else if (
    kind === 'daily-sales' ||
    kind === 'monthly-sales'
  ) {
    const length =
      kind === 'daily-sales' ? 10 : 7

    source = `
      SELECT
        substr(t.date, 1, ${length})
          AS period,

        SUM(
          CASE
            WHEN t.reverses IS NOT NULL
              THEN -1
            ELSE 1
          END
        ) AS count,

        SUM(t.amount) AS amount

      FROM transactions t

      LEFT JOIN transactions original
        ON original.id = t.reverses

      WHERE t.date BETWEEN ? AND ?

      AND COALESCE(
        original.type, t.type
      ) = 'sale'

      GROUP BY
        substr(t.date, 1, ${length})
    `

    args.push(from, to)

    order = 'period DESC'

    searchKeys = [
      'period',
      'count',
      'amount',
    ]

  } else {
    source = `
      SELECT
        t.id,
        t.reference,
        t.type,
        t.date,
        t.party_id,
        t.description,
        t.amount,
        t.method,
        t.reverses,
        t.posted_at,
        p.name AS party,

        CASE
          WHEN t.reverses IS NOT NULL
            THEN 'Reversal'

          WHEN EXISTS(
            SELECT 1
            FROM transactions r
            WHERE r.reverses = t.id
          )
            THEN 'Reversed'

          ELSE 'Posted'
        END AS status,

        COALESCE(
          json_extract(t.data, '$.fine'),
          json_extract(t.data, '$.metalDue'),
          0
        ) AS fine,

        COALESCE(
          json_extract(t.data, '$.credit'),
          0
        ) AS credit,

        EXISTS(
          SELECT 1
          FROM transactions s
          WHERE s.type = 'sale'

          AND json_extract(
            s.data, '$.exchange'
          ) = t.id

          AND NOT EXISTS(
            SELECT 1
            FROM transactions r
            WHERE r.reverses = s.id
          )
        ) AS applied,

        t.rowid AS seq,

        0 AS draft_first,

        '' AS draft_updated

      FROM transactions t

      LEFT JOIN parties p
        ON p.id = t.party_id

      LEFT JOIN transactions original
        ON original.id = t.reverses

      WHERE t.date BETWEEN ? AND ?
    `

    args.push(from, to)

    const transactionTypes:
      Partial<Record<RegisterKind, string>> = {
        sales: 'sale',
        purchases: 'purchase',
        receipts: 'receipt',
        payments: 'payment',
        exchange: 'exchange',
        expenses: 'expense',
      }

    const transactionType =
      transactionTypes[kind]

    if (transactionType) {
      source += `
        AND COALESCE(
          original.type, t.type
        ) = ?
      `

      args.push(transactionType)
    }

    if (kind === 'daily') {
      source += ' AND t.date = ?'
      args.push(DAY())
    }

    if (kind === 'history') {
      source += `
        UNION ALL

        SELECT
          d.id,
          'Draft' AS reference,
          d.type,
          d.date,
          d.party_id,
          'Work in progress'
            AS description,
          NULL AS amount,
          NULL AS method,
          NULL AS reverses,
          NULL AS posted_at,
          p.name AS party,
          'Draft' AS status,
          0 AS fine,
          0 AS credit,
          0 AS applied,
          d.rowid AS seq,
          1 AS draft_first,
          d.updated_at AS draft_updated

        FROM drafts d

        LEFT JOIN parties p
          ON p.id = d.party_id

        WHERE d.date BETWEEN ? AND ?

        AND NOT EXISTS(
          SELECT 1
          FROM transactions t
          WHERE t.id = d.id
        )
      `

      args.push(from, to)
    }

    order = `
      draft_first DESC,
      draft_updated DESC,
      date DESC,
      seq DESC
    `

    searchKeys = [
      'reference',
      'type',
      'party',
      'description',
      'status',
      'method',
      'date',
      'amount',
    ]
  }

  const conditions: string[] = []

  const search =
    options.search?.trim().toLowerCase()

  if (search) {
    const searchable = searchKeys
      .map(
        (key) =>
          `COALESCE(
            CAST(${key} AS TEXT), ''
          )`,
      )
      .join(" || ' ' || ")

    conditions.push(`
      instr(
        lower(${searchable}),
        ?
      ) > 0
    `)

    args.push(search)
  }

  if (
    kind === 'history' &&
    options.type
  ) {
    conditions.push('type = ?')
    args.push(options.type)
  }

  const where = conditions.length
    ? 'WHERE ' +
      conditions.join(' AND ')
    : ''

  const query = `
    SELECT *
    FROM (${source}) AS register_rows
    ${where}
  `

  const [rows, count] =
    await Promise.all([
      all(
        db,
        query + `
          ORDER BY ${order}
          LIMIT ? OFFSET ?
        `,
        ...args,
        limit,
        offset,
      ),

      all<{ total: number }>(
        db,
        `
          SELECT COUNT(*) AS total
          FROM (${query}) AS counted_rows
        `,
        ...args,
      ),
    ])

  const totalCount =
    count[0]?.total ?? 0

  return {
    kind,
    from,
    to,
    rows,
    totalCount,
    limit,
    offset,

    hasMore:
      offset + rows.length < totalCount,
  }
}

