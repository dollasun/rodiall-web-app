import { useState } from 'react'
import { ChevronRight, Cloud, CloudCheck, Minus, Plus, RefreshCw, TriangleAlert } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { TopBar } from '../components/Layout'
import { ScenarioEmpty } from '../components/ScenarioEmpty'
import { StatusBadge, Switch } from '../components/UI'
import { useStorageFlow } from '../components/StorageFlow'
import { useApp, useToast } from '../state/AppState'
import { naira } from '../data/mock'
import {
  BASE_GB,
  CAPACITY_GB,
  RATE,
  SIZES,
  addTerm,
  buildItem,
  cycleWord,
  fmtLong,
  fmtTable,
  isLive,
  leftGb,
  maxOnce,
  offersOnce,
  offersSub,
  openGb,
  perWord,
  planPrice,
  purpose,
  quote,
  renewItem,
  subGb,
} from '../data/storage'

export default function Storage() {
  const { scenario, storage: st } = useApp()
  return (
    <>
      <TopBar title="Storage" variant="profile" />
      <div className="page">
        {scenario !== 'active' ? (
          <ScenarioEmpty area="storage" />
        ) : (
          <div className="st-cols">
            <div className="st-left">
              <StorageSummary st={st} />
              <StorageAlert st={st} />
              <PlanCard st={st} />
              <RecentPurchases st={st} />
            </div>
            {(offersOnce(st) || offersSub(st)) && <BuyCard key={`${st.who}-${st.offers}-${st.sub?.hid || ''}`} st={st} />}
          </div>
        )}
      </div>
    </>
  )
}

/* ---------- storage summary ---------- */
function StorageSummary({ st }) {
  const open = openGb(st)
  const left = leftGb(st)
  const usedPct = Math.min(100, (st.used / open) * 100)
  const parts = [
    ['Base storage', BASE_GB, true],
    ['Purchased', st.once, offersOnce(st) || st.once > 0],
    ['On subscription', subGb(st), offersSub(st) || subGb(st) > 0],
  ].filter((x) => x[2])
  return (
    <section className="st-summary" aria-label="Your storage">
      <div className="st-sum-top">
        <h3>Storage</h3>
        <CloudCheck size={22} aria-hidden="true" />
      </div>
      <div className="st-sum-left">
        <strong>{left} GB</strong>
        <span>left</span>
      </div>
      <div className="st-sum-bar" role="img" aria-label={`${st.used} GB used of ${open} GB open`}>
        <i style={{ width: `${usedPct}%` }} />
      </div>
      <div className="st-sum-use">
        <span>
          <b>{st.used} GB</b> used
        </span>
        <span>
          <b>{open} GB</b> open in total
        </span>
      </div>
      <dl className="st-sum-parts">
        {parts.map(([k, v]) => (
          <div key={k}>
            <dt>{k}</dt>
            <dd>{v} GB</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function StorageAlert({ st }) {
  const flow = useStorageFlow()
  const s = st.sub
  const left = leftGb(st)
  let a = null
  if (s && s.status === 'ended' && left === 0) a = ['danger', 'You cannot save new files', `Your files are safe. ${offersOnce(st) || offersSub(st) ? 'Add storage' : 'Free up space'}, or delete ${Math.round((st.used - openGb(st)) * 10) / 10 || 0} GB.`]
  else if (s && s.status === 'missed') a = ['warning', 'Renewal payment failed', `Pay by ${fmtLong(s.grace)} to keep your ${s.gb} GB.`]
  else if (left === 0) a = ['danger', 'Your storage is full', 'Add storage to save new files.']
  if (!a) return null
  return (
    <div className={`st-alert ${a[0]}`} role="alert">
      <span className="st-alert-ic">
        <TriangleAlert size={16} />
      </span>
      <div className="st-alert-text">
        <b>{a[1]}</b>
        <span>{a[2]}</span>
      </div>
      {s && s.status === 'missed' && (
        <button className="btn btn-primary btn-sm" onClick={() => flow.openCheckout(renewItem(st))}>
          Pay now
        </button>
      )}
    </div>
  )
}

function PlanCard({ st }) {
  const flow = useStorageFlow()
  const navigate = useNavigate()
  const s = st.sub
  if (!isLive(st) || s.status !== 'active') return null
  const over = Math.round((st.used - BASE_GB - st.once) * 10) / 10
  const line = s.auto
    ? s.next
      ? `Changes to ${s.next.gb} GB ${cycleWord(s.next.cy)} on ${fmtLong(s.renew)}`
      : `Renews ${fmtLong(s.renew)} for ${naira(s.price)}`
    : `Ends ${fmtLong(s.renew)}.${over > 0 ? ` Free up ${over} GB by then.` : ''}`
  return (
    <section className="card st-plan">
      <span className="st-plan-ic">
        <RefreshCw size={18} />
      </span>
      <div className="st-plan-text">
        <b>
          {s.gb} GB {cycleWord(s.cy)} plan
        </b>
        <span>{line}</span>
      </div>
      <button className="st-link st-plan-hist" onClick={() => navigate('/purchase-history')}>
        Subscription history
      </button>
      <label className="st-plan-auto">
        <span>Auto renew</span>
        <Switch on={s.auto} onChange={flow.setAuto} label="Auto renew" />
      </label>
    </section>
  )
}

const RECENT_COUNT = 5 // latest storage records shown on the page; See all opens the full history

function RecentPurchases({ st }) {
  const navigate = useNavigate()
  const flow = useStorageFlow()
  const list = st.hist.slice(0, RECENT_COUNT)
  return (
    <section className="card st-recent">
      <div className="card-head" style={{ marginBottom: 12 }}>
        <h3 className="card-title">Recent Purchases</h3>
        <button className="st-link" onClick={() => navigate('/purchase-history?tab=payments')}>
          See all
        </button>
      </div>
      {list.length === 0 ? (
        <p className="card-sub">No storage purchases yet.</p>
      ) : (
        <div className="st-rec-list">
          {list.map((h) => (
            <button key={h.id} className="st-rec" onClick={() => flow.openDetails(h.id)}>
              <span className="st-rec-ic">{h.mode === 'sub' ? <RefreshCw size={15} /> : <Cloud size={15} />}</span>
              <span className="st-rec-main">
                <b>{purpose(h)}</b>
                <small>{h.id}</small>
              </span>
              <span className="st-rec-side">
                <b>{naira(h.cost)}</b>
                {h.status === 'Successful' ? <small>{fmtTable(h.date)}</small> : <StatusBadge status={h.status} />}
              </span>
              <ChevronRight size={16} className="st-rec-chev" aria-hidden="true" />
            </button>
          ))}
        </div>
      )}
    </section>
  )
}

/* ---------- buy ---------- */
const LOW_SHARE = 0.1 // under 10% of open space free: lead with the next plan up

/* plan tile to select first: the current plan, or the next size up when the customer is running out of space */
function startSize(st) {
  const s = st.sub
  if (!s) return 5
  if (s.status !== 'active' || leftGb(st) >= openGb(st) * LOW_SHARE) return s.gb
  const up = SIZES.find((x) => x.gb > s.gb && openGb(st) - s.gb + x.gb <= CAPACITY_GB)
  return up ? up.gb : s.gb
}

function BuyCard({ st }) {
  const flow = useStorageFlow()
  const { setStorage } = useApp()
  const toast = useToast()
  const live = isLive(st)
  const both = offersOnce(st) && offersSub(st)
  const [sel, setSel] = useState(() => ({
    tab: offersSub(st) && (st.sub || !offersOnce(st)) ? 'sub' : 'once',
    qty: 5,
    size: startSize(st),
    cy: st.sub?.cy || 'm',
  }))
  const max = maxOnce(st)
  const qty = Math.max(1, Math.min(sel.qty, max))
  const it = buildItem(st, { ...sel, qty })
  const s = st.sub
  const tab = (t) => setSel((x) => ({ ...x, tab: t, ...(t === 'sub' && live ? { size: startSize(st), cy: s.cy } : {}) }))

  const downgrade = () => {
    const n = { gb: sel.size, cy: sel.cy }
    setStorage((x) => ({ ...x, sub: { ...x.sub, auto: true, next: n } }))
    setSel((x) => ({ ...x, size: s.gb, cy: s.cy }))
    toast('Plan change set', { msg: `You move to ${n.gb} GB ${cycleWord(n.cy)} on ${fmtLong(s.renew)}.` })
  }
  const keep = () => {
    setStorage((x) => {
      const sub = { ...x.sub }
      delete sub.next
      return { ...x, sub }
    })
    toast('Plan kept', { msg: `You stay on ${s.gb} GB ${cycleWord(s.cy)}.` })
  }

  let body
  let action = null
  if (sel.tab === 'once') {
    if (max < 1) body = <p className="st-note">All the storage on this phone is already open.</p>
    else {
      const nudge = [10, 20].find((g) => g > qty && g <= max && quote(g).cost <= it.cost)
      body = (
        <>
          <div className="st-qty">
            <span>Quantity</span>
            <div className="stepper">
              <button type="button" aria-label="1 GB less" disabled={qty <= 1} onClick={() => setSel((x) => ({ ...x, qty: qty - 1 }))}>
                <Minus size={14} />
              </button>
              <span aria-live="polite">{qty} GB</span>
              <button type="button" aria-label="1 GB more" disabled={qty >= max} onClick={() => setSel((x) => ({ ...x, qty: qty + 1 }))}>
                <Plus size={14} />
              </button>
            </div>
          </div>
          <div className="st-quick" role="group" aria-label="Quick sizes">
            {[1, 5, 10, 20].map((g) => (
              <button key={g} type="button" aria-pressed={qty === g} className={qty === g ? 'on' : ''} disabled={g > max} onClick={() => setSel((x) => ({ ...x, qty: g }))}>
                {g} GB
                {quote(g).off > 0 && <small>{quote(g).off}% off</small>}
              </button>
            ))}
          </div>
          <div className="detail-box">
            <Row k={`Subtotal (${naira(RATE)} per GB)`} v={naira(it.full)} />
            {it.off > 0 && <Row k={`Discount (${it.off}%)`} v={<span className="st-good">-{naira(it.full - it.cost)}</span>} />}
            <Row k="Validity" v="Does not expire" />
            <Row k="Total" v={naira(it.cost)} total />
          </div>
          {nudge && (
            <button type="button" className="st-nudge" onClick={() => setSel((x) => ({ ...x, qty: nudge }))}>
              <span>
                {nudge} GB costs {quote(nudge).cost === it.cost ? 'the same' : `${naira(it.cost - quote(nudge).cost)} less`}
              </span>
              <u>Get {nudge} GB</u>
            </button>
          )}
        </>
      )
      action = (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => flow.openCheckout(it)}>
          Buy {qty} GB for {naira(it.cost)}
        </button>
      )
    }
  } else {
    const tiles = (
      <>
        <div className="st-cycle" role="group" aria-label="Billing">
          {[
            ['m', 'Monthly'],
            ['y', 'Annual'],
          ].map(([k, l]) => (
            <button key={k} type="button" aria-pressed={sel.cy === k} className={sel.cy === k ? 'on' : ''} onClick={() => setSel((x) => ({ ...x, cy: k }))}>
              {l}
              {k === 'y' && st.annualOff > 0 && <span className="st-save">Save {st.annualOff}%</span>}
            </button>
          ))}
        </div>
        <div className="st-tiles" role="radiogroup" aria-label="Subscription size">
          {SIZES.map((p) => {
            const off = BASE_GB + st.once + p.gb > CAPACITY_GB
            const q = planPrice(p.gb, sel.cy, st.annualOff)
            const mine = s && s.gb === p.gb && s.cy === sel.cy
            const tag = off ? 'Too big for this phone' : mine ? (live ? 'Your plan' : 'Your last plan') : live && s.next && s.next.gb === p.gb && s.next.cy === sel.cy ? `Starts ${fmtLong(s.renew)}` : ''
            const on = sel.size === p.gb
            return (
              <button key={p.gb} type="button" role="radio" aria-checked={on} disabled={off} className={`st-tile ${on ? 'on' : ''}`} onClick={() => setSel((x) => ({ ...x, size: p.gb }))}>
                <span className={`radio ${on ? 'on' : ''}`} />
                <strong>{p.gb} GB</strong>
                <span className="st-tile-price">
                  {naira(q.cost)} <small>{perWord(sel.cy)}</small>
                </span>
                {tag ? <small className="st-tile-tag">{tag}</small> : q.off > 0 ? <small className="st-good">You save {naira(q.full - q.cost)}</small> : null}
              </button>
            )
          })}
        </div>
      </>
    )
    if (it.kind === 'current') {
      body = (
        <>
          {tiles}
          {!s.next && <p className="st-note center">This is your plan. Pick another to change it.</p>}
        </>
      )
      if (s.next)
        action = (
          <button className="btn btn-outline btn-lg btn-block" onClick={keep}>
            Stay on {s.gb} GB {cycleWord(s.cy)}
          </button>
        )
    } else if (it.kind === 'downgrade') {
      const set = s.next && s.next.gb === it.gb && s.next.cy === it.cy
      const free = Math.round((st.used - it.after) * 10) / 10
      body = (
        <>
          {tiles}
          <p className="st-note">
            {set
              ? `You move to ${it.gb} GB ${cycleWord(it.cy)} on ${fmtLong(s.renew)}.`
              : `Nothing to pay today. From ${fmtLong(s.renew)} you pay ${naira(it.cost)} ${perWord(it.cy)} for ${it.gb} GB.${free > 0 ? ` Free up ${free} GB before then to keep saving files.` : ''}`}
          </p>
        </>
      )
      if (!set)
        action = (
          <button className="btn btn-primary btn-lg btn-block" onClick={downgrade}>
            Switch to {it.gb} GB {cycleWord(it.cy)}
          </button>
        )
    } else {
      body = (
        <>
          {tiles}
          <div className="detail-box">
            {sel.cy === 'y' ? (
              it.off > 0 ? <Row k={`Annual discount (${it.off}%)`} v={<span className="st-good">-{naira(it.full - it.cost)}</span>} /> : <Row k="Billed for" v="12 months" />
            ) : (
              <Row k="Next renewal" v={fmtLong(addTerm(st.clock, 'm'))} />
            )}
            <Row k="Pay today" v={naira(it.cost)} total />
          </div>
        </>
      )
      const verb = it.kind === 'upgrade' ? (it.gb === s.gb ? 'Switch to annual' : 'Upgrade') : it.kind === 'renew' ? 'Renew' : 'Subscribe'
      action = (
        <button className="btn btn-primary btn-lg btn-block" onClick={() => flow.openCheckout(it)}>
          {verb} for {naira(it.cost)}
        </button>
      )
    }
  }

  return (
    <section className="card st-buy">
      <h3 className="card-title">Upgrade Your Storage</h3>
      {both && (
        <div className="st-seg" role="tablist" aria-label="Purchase type">
          <button role="tab" aria-selected={sel.tab === 'once'} className={sel.tab === 'once' ? 'on' : ''} onClick={() => tab('once')}>
            <b>One-off</b>
            <small>Pay once, keep it</small>
          </button>
          <button role="tab" aria-selected={sel.tab === 'sub'} className={sel.tab === 'sub' ? 'on' : ''} onClick={() => tab('sub')}>
            <b>Subscription</b>
            <small>Monthly or annual</small>
          </button>
        </div>
      )}
      {body}
      {action}
    </section>
  )
}

function Row({ k, v, total }) {
  return (
    <div className={`detail-row ${total ? 'st-total' : ''}`}>
      <span className="k">{k}</span>
      <span className="v">{v}</span>
    </div>
  )
}
