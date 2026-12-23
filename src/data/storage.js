/**
 * Storage purchase model (per the storage purchase prototype).
 * - One-off: pay once per GB, keep it. Bigger sizes get a tier discount.
 * - Subscription: monthly or annual per size; annual = 12 months less the discount the company sets.
 * - Payment: Paystack (saved card, or other Paystack options: new card, transfer, bank, USSD) or MoMo.
 * Dates are ISO strings (YYYY-MM-DD) read as UTC so month maths never drifts with the time zone.
 */
import { naira } from './mock'

export const BASE_GB = 64 // storage that ships with the phone
export const CAPACITY_GB = 128 // the most the phone can open
export const RATE = 1000 // one-off price per GB (NGN)
export const MAX_ONCE = 20 // most GB in one one-off purchase
export const TIERS = [
  [20, 20],
  [10, 10],
] // [from GB, % off]
export const SIZES = [
  { gb: 1, price: 500 },
  { gb: 5, price: 1500 },
  { gb: 10, price: 2500 },
  { gb: 20, price: 4500 },
] // monthly subscription prices
export const GRACE_DAYS = 3
export const MERCHANT = 'RetailCode Limited'

/* ---------- dates ---------- */
const D = (s) => new Date(s + 'T00:00:00Z')
const iso = (d) => d.toISOString().slice(0, 10)
export const todayISO = () => {
  const n = new Date()
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`
}
export const addDays = (s, n) => {
  const d = D(s)
  d.setUTCDate(d.getUTCDate() + n)
  return iso(d)
}
export const addMonths = (s, n) => {
  const d = D(s)
  const day = d.getUTCDate()
  d.setUTCDate(1)
  d.setUTCMonth(d.getUTCMonth() + n)
  const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate()
  d.setUTCDate(Math.min(day, last))
  return iso(d)
}
export const addTerm = (s, cy) => addMonths(s, cy === 'y' ? 12 : 1)
/** 23 Dec 2026 (sentences) */
export const fmtLong = (s) => D(s).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }).replace('Sept', 'Sep')
/** 23-12-2026 (tables, like the rest of the portal) */
export const fmtTable = (s) => s.split('-').reverse().join('-')

/* ---------- pricing ---------- */
export const quote = (gb) => {
  const off = (TIERS.find((t) => gb >= t[0]) || [0, 0])[1]
  const full = gb * RATE
  return { off, full, cost: Math.round((full * (100 - off)) / 100) }
}
export const planPrice = (gb, cy, annualOff) => {
  const m = SIZES.find((x) => x.gb === gb).price
  const full = cy === 'y' ? m * 12 : m
  const off = cy === 'y' ? annualOff : 0
  return { monthly: m, full, off, cost: Math.round((full * (100 - off)) / 100) }
}
export const cycleWord = (cy) => (cy === 'y' ? 'annual' : 'monthly')
export const perWord = (cy) => (cy === 'y' ? 'a year' : 'a month')

export const newPurchaseId = () =>
  'PLUG_STG_' + Array.from({ length: 16 }, () => 'ABCDEFGHJKLMNPQRSTUVWXYZ0123456789'[Math.floor(Math.random() * 34)]).join('')

/* ---------- labels ---------- */
export const METHOD = { card: 'Card', momo: 'MoMo', transfer: 'Bank transfer', bank: 'Bank', ussd: 'USSD' }
export const paidWith = (h) => (h.by === 'card' ? `Card ending ${h.last4 || '••••'}` : METHOD[h.by])
export const planType = (h) => (h.mode === 'once' ? 'One-off' : h.cy === 'y' ? 'Annual subscription' : 'Monthly subscription')
export const purpose = (h) => (h.mode === 'once' ? `${h.gb} GB one-off storage` : `${h.gb} GB ${cycleWord(h.cy)} storage`)
export const duration = (h) => (h.mode === 'once' ? 'Does not expire' : h.cy === 'y' ? '12 months' : '1 month')

/* ---------- seed ---------- */
export const CUSTOMER_STATES = [
  ['none', 'No subscription'],
  ['active', 'Monthly plan'],
  ['annual', 'Annual plan'],
  ['off', 'Auto renew off'],
  ['missed', 'Renewal failed'],
  ['ended', 'Ended'],
  ['full', 'Storage full'],
]
export const OUTCOMES = [
  ['ok', 'Succeeds'],
  ['fail', 'Fails'],
  ['slow', 'Takes long'],
  ['offline', 'Phone offline'],
]

/** Bump when the storage demo data changes shape or defaults, so browsers with older saved data get the new seed */
export const STORAGE_VERSION = 4

export function seedStorage(opts = {}) {
  const o = { who: 'active', offers: 'both', annualOff: 10, next: 'ok', last4: '7852', ...opts }
  const today = todayISO()
  const has = !['none', 'full'].includes(o.who)
  const cy = o.who === 'annual' ? 'y' : 'm'
  const rec = (mode, gb, cost, date, id, x = {}) => ({ mode, gb, cost, date, id, by: 'card', last4: o.last4, status: 'Successful', ...x })
  const hist = [
    rec('once', 2, quote(2).cost, addDays(today, -3), 'PLUG_STG_7QWM2XK9RB4TZ1HD'),
    rec('once', 3, quote(3).cost, addDays(today, -25), 'PLUG_STG_M5CV8JP3NY6LGA0E', { by: 'momo', last4: undefined }),
    rec('once', 4, quote(4).cost, addDays(today, -52), 'PLUG_STG_H3TD9WK6FA2QXP8B'),
    // the MoMo request for that 4 GB was declined the day before, then paid by card
    rec('once', 4, quote(4).cost, addDays(today, -53), 'PLUG_STG_V7NB4RJ1CE8YMK5S', { by: 'momo', last4: undefined, status: 'Failed' }),
    rec('once', 1, quote(1).cost, addDays(today, -81), 'PLUG_STG_Q1XF6LS3GU9HDW4Z'),
  ]
  let sub = null
  if (has) {
    // start dates chosen so each state reads true today
    const start = {
      active: addDays(today, -8),
      annual: addDays(today, -69),
      off: addDays(today, -8),
      missed: addMonths(today, -1),
      ended: addDays(addMonths(today, -1), -3),
    }[o.who]
    const p = planPrice(5, cy, o.annualOff)
    const id = 'PLUG_STG_R4HT9BD6WQ2KXN7S'
    hist.push(rec('sub', 5, p.cost, start, id, { cy, end: addTerm(start, cy) }))
    // earlier monthly renewals of the same plan, so the subscription history shows the recurring payments
    const earlier = { active: 3, off: 3, annual: 2, missed: 2, ended: 2 }[o.who] || 0
    const ids = ['PLUG_STG_E8YL3GZ5VC1PMJ0F', 'PLUG_STG_K2NW7QX4TB9DRV3H', 'PLUG_STG_Z6PC1MH8JS5YFA2L']
    for (let k = 1; k <= earlier; k++) {
      const from = addMonths(start, -k)
      hist.push(rec('sub', 5, planPrice(5, 'm', 0).cost, from, ids[k - 1], { cy: 'm', end: addMonths(start, -k + 1) }))
    }
    sub = {
      gb: 5,
      cy,
      price: p.cost,
      renew: addTerm(start, cy),
      auto: !['off', 'ended'].includes(o.who),
      by: 'card',
      status: o.who === 'missed' || o.who === 'ended' ? o.who : 'active',
      hid: id,
    }
    if (o.who === 'missed') sub.grace = addDays(sub.renew, GRACE_DAYS)
  }
  hist.sort((a, b) => (a.date < b.date ? 1 : -1))
  return {
    ...o,
    v: STORAGE_VERSION,
    clock: today,
    once: 10, // GB bought one-off (2 + 3 + 4 + 1 above; the failed attempt adds nothing)
    used: has ? 75.2 : o.who === 'full' ? 74 : 18.8,
    sub,
    hist,
  }
}

/* ---------- derived ---------- */
export const isLive = (st) => !!st.sub && st.sub.status !== 'ended'
export const subGb = (st) => (isLive(st) ? st.sub.gb : 0)
export const openGb = (st) => BASE_GB + st.once + subGb(st)
const r1 = (n) => Math.round(n * 10) / 10
export const leftGb = (st) => Math.max(0, r1(openGb(st) - st.used))
export const maxOnce = (st) => Math.min(MAX_ONCE, CAPACITY_GB - openGb(st))
export const offersOnce = (st) => st.offers !== 'sub'
export const offersSub = (st) => st.offers !== 'once'
export const isCurrent = (st, h) => !!st.sub && st.sub.hid === h.id && st.sub.status !== 'ended'

/** Status of a subscription record as the history shows it */
export const subStatus = (st, h) => {
  if (h.status !== 'Successful') return h.status
  if (!isCurrent(st, h)) return 'Expired'
  return st.sub.status === 'missed' ? 'Payment due' : 'Active'
}
export const renewalLine = (st, h) => {
  if (h.mode !== 'sub' || h.status === 'Failed') return null
  if (h.status !== 'Successful') return ['Next renewal', 'After payment is confirmed']
  if (!isCurrent(st, h)) return ['Expired', fmtLong(h.end)]
  if (st.sub.status === 'missed') return ['Renewal due', fmtLong(st.sub.renew)]
  return [st.sub.auto ? 'Next renewal' : 'Ends', fmtLong(st.sub.renew)]
}
export const expiryOf = (st, h) => (isCurrent(st, h) ? st.sub.renew : h.end)

/** What the customer is about to buy from the Upgrade card */
export function buildItem(st, sel) {
  if (sel.tab === 'once') {
    const q = quote(sel.qty)
    return { mode: 'once', kind: 'once', gb: sel.qty, ...q, after: openGb(st) + sel.qty }
  }
  const p = planPrice(sel.size, sel.cy, st.annualOff)
  const s = st.sub
  const same = !!s && s.gb === sel.size && s.cy === sel.cy
  const rank = (c) => (c === 'y' ? 1 : 0)
  let kind
  if (!isLive(st)) kind = same ? 'renew' : 'new'
  else if (same) kind = s.status === 'missed' ? 'renew' : 'current'
  else kind = sel.size >= s.gb && rank(sel.cy) >= rank(s.cy) ? 'upgrade' : 'downgrade'
  return { mode: 'sub', cy: sel.cy, gb: sel.size, ...p, kind, after: BASE_GB + st.once + sel.size }
}
export const renewItem = (st) => ({ ...buildItem(st, { tab: 'sub', size: st.sub.gb, cy: st.sub.cy }), kind: 'renew' })

export const itemTitle = (st, it) =>
  it.kind === 'upgrade'
    ? it.gb === st.sub.gb
      ? `Switch ${it.gb} GB to annual`
      : `Change to ${it.gb} GB`
    : it.kind === 'renew'
      ? `Renew ${it.gb} GB`
      : `Add ${it.gb} GB to your phone`

/** Apply a finished payment to the storage state. Returns the next state and the new record. */
export function settlePayment(st, it, { by, last4, auto, result }) {
  const status = { ok: 'Successful', fail: 'Failed', slow: 'Pending', offline: 'Waiting for phone' }[result]
  const h = { mode: it.mode, gb: it.gb, cost: it.cost, date: st.clock, id: newPurchaseId(), by, status }
  if (by === 'card') h.last4 = last4
  if (it.mode === 'sub') {
    h.cy = it.cy
    h.end = addTerm(st.clock, it.cy)
  }
  const next = { ...st, hist: [h, ...st.hist] }
  if (result === 'ok') {
    if (it.mode === 'once') next.once = st.once + it.gb
    else {
      if (isLive(st) && it.kind === 'upgrade') next.hist = next.hist.map((x) => (x.id === st.sub.hid ? { ...x, end: st.clock } : x))
      next.sub = {
        gb: it.gb,
        cy: it.cy,
        price: it.cost,
        renew: h.end,
        auto: !!auto && (by === 'card' || by === 'momo'),
        by: by === 'momo' ? 'momo' : 'card',
        status: 'active',
        hid: h.id,
      }
    }
  }
  return { next, rec: h }
}

/** Move the storage clock to the renewal (or grace) date and run what happens there. */
export function runRenewal(st, last4) {
  const s = st.sub
  if (!s) return { next: st }
  if (s.status === 'missed') return { next: { ...st, clock: addDays(s.grace, 1), sub: { ...s, status: 'ended', auto: false } }, event: 'ended' }
  const clock = s.renew
  if (!s.auto) return { next: { ...st, clock, sub: { ...s, status: 'ended' } }, event: 'ended' }
  const n = s.next || s
  const p = planPrice(n.gb, n.cy, st.annualOff)
  const ok = st.next !== 'fail'
  const h = { mode: 'sub', gb: n.gb, cy: n.cy, cost: p.cost, date: clock, id: newPurchaseId(), by: s.by, status: ok ? 'Successful' : 'Failed', end: addTerm(clock, n.cy) }
  if (s.by === 'card') h.last4 = last4
  const hist = [h, ...st.hist]
  if (ok) return { next: { ...st, clock, hist, sub: { gb: n.gb, cy: n.cy, price: p.cost, renew: h.end, auto: true, by: s.by, status: 'active', hid: h.id } }, event: 'renewed', rec: h }
  return { next: { ...st, clock, hist, sub: { ...s, status: 'missed', grace: addDays(clock, GRACE_DAYS) } }, event: 'failed', rec: h }
}
export const renewalDate = (st) => (st.sub?.status === 'missed' ? addDays(st.sub.grace, 1) : st.sub?.renew)

/** Facts for a record's receipt / details. Values are plain strings. */
export function receiptRows(st, h) {
  const r = renewalLine(st, h)
  return [
    ['Purchase ID', h.id],
    ['Plan type', planType(h)],
    ['Size', `${h.gb} GB`],
    ...(h.mode === 'sub' ? [['Duration', duration(h)]] : []),
    ['Amount', naira(h.cost)],
    ['Date', fmtTable(h.date)],
    ['Paid with', paidWith(h)],
    ...(r ? [r] : []),
  ]
}

/** Subscription details (Purchase History › Subscriptions), same fields as the table */
export function subDetailRows(st, h) {
  return [
    ['Purchase ID', h.id],
    ['Subscription Type', `${h.gb} GB storage`],
    ['Payment Type', paidWith(h)],
    ['Duration', h.cy === 'y' ? 'Annual (12 months)' : 'Monthly (1 month)'],
    ['Price', naira(h.cost)],
    ['Date of Purchase', fmtTable(h.date)],
    ['Expiration Date', h.status === 'Successful' ? fmtTable(expiryOf(st, h)) : '—'],
  ]
}
