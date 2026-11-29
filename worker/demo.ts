import { DAY, post, type Entry } from './engine'

const id = (n: number) =>
  '00000000-0000-4000-8000-' + n.toString(16).padStart(12, '0')
const customers = [
  'Aarohi Mehta',
  'Rohan Bansal',
  'Diya Sethi',
  'Ishaan Rao',
  'Meera Khanna',
  'Ananya Joshi',
  'Vedant Shah',
  'Tara Malhotra',
  'Naina Desai',
  'Arjun Kapoor',
  'Kavya Patel',
  'Reyansh Jain',
  'Mira Gupta',
  'Priya Soni',
  'Vikram Agarwal',
  'Saanvi Reddy',
  'Avni Sharma',
  'Anirudh Roy',
  'Pooja Nair',
  'Krish Verma',
  'Ira Menon',
  'Riya Chawla',
  'Neil Kulkarni',
  'Pari Bhatia',
  'Disha Mukherjee',
]
const suppliers = [
  'Aurum Bullion House',
  'Marwar Silver Works',
  'Kundan Ornaments',
  'Shree Metals',
  'Rajputana Findings',
  'Pearl Street Gems',
  'Jantar Gold Traders',
  'Kesari Refinery',
  'Ivory Stone Supply',
  'Rajat Alloys',
]
const karigars = [
  'Mohan Lal',
  'Iqbal Khan',
  'Manish Sutar',
  'Gopal Sharma',
  'Rafiq Ali',
]
const pieces = [
  'Lotus Filigree Ring',
  'Sunburst Jhumka',
  'Heirloom Kundan Necklace',
  'Classic Box Chain',
  'Meenakari Kada',
  'Twist Link Bracelet',
  'Moonstone Pendant',
  'Payal Anklet Pair',
  'Minted Lakshmi Coin',
  'Stamped Bullion Bar',
  'Black Bead Mangalsutra',
  'Temple Gold Choker',
]
const cats = [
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
  'Necklaces',
]
let base = new Date(DAY() + 'T12:00:00Z')
const days = (offset: number) =>
  new Date(base.getTime() + offset * 86400000).toISOString().slice(0, 10)
const entries: Entry[] = []
let next = 1000
const add = (
  type: Entry['type'],
  fields: Entry['fields'],
  party?: string,
  date = days(0),
) => {
  const key = id(next++)
  entries.push({ id: key, type, date, party, fields })
  return key
}
const pay = (amount: number, method = 'cash') => ({
  amount: String(amount),
  method,
})
function buildEntries() {
  entries.length = 0
  next = 1000
  add('capital', pay(680000, 'bank'), undefined, days(-171))
  add('capital', pay(285000), undefined, days(-171))
  for (let index = 0; index < 6; index++) {
    const date = days(-153 + index * 29)
    add(
      'purchase',
      {
        mode: 'raw',
        metal: 'Gold',
        purity: '999',
        gross: '48',
        rate: String(7130 + index * 155),
        paid: '25000',
        method: 'bank',
        invoice: 'DEMO-G-' + index,
        name: '24K gold bullion intake',
      },
      id(100),
      date,
    )
    add(
      'purchase',
      {
        mode: 'raw',
        metal: 'Silver',
        purity: '999',
        gross: '450',
        rate: String(83 + index * 2),
        paid: '8000',
        method: 'bank',
        invoice: 'DEMO-S-' + index,
        name: 'Fine silver grain intake',
      },
      id(101),
      date,
    )
    for (let j = 0; j < 4; j++) {
      const n = index * 4 + j
      const metal = j === 3 ? 'Silver' : 'Gold'
      const item = add(
        'purchase',
        {
          name: pieces[n % pieces.length],
          mode: 'finished',
          category: cats[n % cats.length],
          metal,
          purity: metal === 'Gold' ? '916' : '925',
          gross: String(5 + j * 2.4),
          price: String(metal === 'Gold' ? 42000 + j * 16800 : 3400),
          rate: metal === 'Gold' ? String(7100 + index * 140) : '89',
          making: '650',
          sku: 'ARCH-' + String(n + 1).padStart(3, '0'),
          paid: metal === 'Gold' ? '2500' : '1000',
          method: 'bank',
          invoice: 'HIST-' + n,
        },
        id(102 + (n % 8)),
        date,
      )
      add(
        'sale',
        {
          name: pieces[n % pieces.length],
          items: [item],
          making: metal === 'Gold' ? '2800' : '450',
          paid: j === 3 ? '1900' : String(28000 + j * 7300),
          method: ['cash', 'bank', 'upi', 'card'][j],
        },
        id(1 + (n % 25)),
        days(-151 + index * 29),
      )
    }
    add(
      'expense',
      {
        ...pay(7800 + index * 575, 'bank'),
        name: 'Showroom operating expenses',
      },
      undefined,
      date,
    )
    add(
      'expense',
      { ...pay(1350 + index * 195), name: 'Packaging and store supplies' },
      undefined,
      days(-148 + index * 29),
    )
    add(
      'income',
      { ...pay(2100 + index * 150, 'upi'), name: 'Jewellery service income' },
      undefined,
      days(-146 + index * 29),
    )
    add(
      'receipt',
      { ...pay(2100 + index * 120, 'bank'), name: 'Customer balance receipt' },
      id(1 + index * 4),
      days(-146 + index * 29),
    )
  }
  for (let n = 0; n < 40; n++) {
    const metal = n % 5 === 3 ? 'Silver' : 'Gold'
    const p = n % pieces.length
    const gross = metal === 'Gold' ? 5 + (n % 10) * 1.2 : 22 + (n % 12) * 3.5
    add(
      'stock',
      {
        name:
          pieces[p] +
          (n >= 12
            ? ' · ' +
              ['Heritage', 'Signature', 'Classic'][Math.floor(n / 12) - 1]
            : ''),
        category: cats[p],
        metal,
        purity: metal === 'Silver' ? '925' : n % 7 === 0 ? '750' : '916',
        gross: gross.toFixed(3),
        stone: n % 4 === 0 ? '0.120' : '0',
        cost: String(Math.round(gross * (metal === 'Gold' ? 6700 : 82))),
        price: String(Math.round(gross * (metal === 'Gold' ? 8350 : 127))),
        sku:
          (metal === 'Gold' ? 'GL' : 'SL') +
          '-' +
          String(n + 1).padStart(3, '0'),
        huid: metal === 'Gold' ? 'SJ' + String(5410 + n) : '',
        location: n % 3 === 0 ? 'Main vault' : 'Showroom',
      },
      undefined,
      days(-19 + (n % 7)),
    )
  }
  for (let n = 0; n < 10; n++)
    add(
      'job-issue',
      {
        name: pieces[n] + ' commission',
        lot: n % 4 === 3 ? 'Silver-999-raw' : 'Gold-999-raw',
        gross: n % 4 === 3 ? '35' : String(8 + (n % 4)),
        expected: days(n - 2),
      },
      id(200 + (n % 5)),
      days(-12 + (n % 6)),
    )
  for (let n = 0; n < 15; n++)
    add(
      'order',
      {
        name: pieces[n % pieces.length] + ' bespoke order',
        metal: n % 4 === 3 ? 'Silver' : 'Gold',
        purity: n % 4 === 3 ? '925' : '916',
        gross: String(16 + n),
        rate: n % 4 === 3 ? '96' : '8520',
        making: '2500',
        paid: n % 4 === 3 ? '1000' : String(5000 + n * 700),
        method: n % 2 ? 'upi' : 'bank',
        expected: days(n - 3),
        karigar: id(200 + (n % 5)),
      },
      id(1 + n),
      days(-15 + (n % 8)),
    )
  add(
    'exchange',
    {
      name: 'Old 22K family bangles',
      metal: 'Gold',
      purity: '900',
      gross: '9.45',
      deductions: '0.310',
      rate: '7870',
      discount: '800',
    },
    id(7),
    days(-3),
  )
  add(
    'purchase',
    {
      mode: 'raw',
      metal: 'Silver',
      purity: '999',
      gross: '500',
      rate: '97',
      metalDue: '120',
      settlementRate: '97',
      paid: '5000',
      invoice: 'DEMO-S-088',
      name: 'Silver grains · mixed settlement',
    },
    id(101),
    days(-2),
  )
  add(
    'payment',
    { ...pay(18000, 'bank'), name: 'Supplier invoice settlement' },
    id(100),
    days(-1),
  )
  const first = add('stock', {
    name: 'Royal Lotus Gold Ring',
    category: 'Rings',
    metal: 'Gold',
    purity: '916',
    gross: '8.680',
    cost: '51730',
    price: '70750',
    sku: 'GL-041',
  })
  const second = add('stock', {
    name: 'Hammered Silver Bracelet',
    category: 'Bracelets',
    metal: 'Silver',
    purity: '925',
    gross: '36.300',
    cost: '3100',
    price: '5250',
    sku: 'SL-042',
  })
  add(
    'sale',
    {
      items: [first],
      making: '5500',
      paid: '50000',
      method: 'upi',
      name: 'Royal Lotus Gold Ring',
    },
    id(1),
  )
  add(
    'sale',
    {
      items: [second],
      making: '760',
      paid: '6190.30',
      method: 'cash',
      name: 'Hammered Silver Bracelet',
    },
    id(2),
  )
  add(
    'purchase',
    {
      mode: 'raw',
      metal: 'Gold',
      purity: '995',
      gross: '16.450',
      rate: '8100',
      paid: '60000',
      method: 'bank',
      invoice: 'DEMO-G-091',
      name: 'Gold bullion acquisition',
    },
    id(100),
  )
  add('expense', { ...pay(3900), name: 'Showroom supplies' })
}
export async function seed(db: D1Database, baseDate = DAY()) {
  base = new Date(baseDate + 'T12:00:00Z')
  buildEntries()
  const parties = [
    ...customers.map((name, i) => [id(i + 1), name, 'customer']),
    ...suppliers.map((name, i) => [id(i + 100), name, 'supplier']),
    ...karigars.map((name, i) => [id(i + 200), name, 'karigar']),
  ]
  await db.batch([
    ...parties.map(([key, name, type], i) =>
      db
        .prepare(
          'INSERT OR IGNORE INTO parties(id,name,type,phone,email,address,notes) VALUES(?,?,?,?,?,?,?)',
        )
        .bind(
          key,
          name,
          type,
          '+91 00000 ' + String(i + 100).padStart(5, '0'),
          name.toLowerCase().replaceAll(/[^a-z]+/g, '.') + '@example.invalid',
          'Jaipur, Rajasthan',
          'Fictional demonstration record',
        ),
    ),
    ...Array.from({ length: 6 }, (_, i) =>
      db
        .prepare('INSERT OR IGNORE INTO rates VALUES(?,?,?,?,?,?)')
        .bind(
          id(500 + i),
          days(-150 + i * 30) + 'T03:30:00.000Z',
          7625000 + i * 224160,
          9130000 + i * 1088000,
          999,
          999,
        ),
    ),
    db.prepare("INSERT OR IGNORE INTO settings VALUES('owner','Soni')"),
  ])
  for (const entry of entries) await post(db, entry)
}
