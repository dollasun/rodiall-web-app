import { useRef } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { CalendarClock, FlaskConical, RotateCcw } from 'lucide-react'
import { Popover, useToggle } from './UI'
import { useApp, useToast } from '../state/AppState'
import { naira } from '../data/mock'
import { CUSTOMER_STATES, OUTCOMES, fmtLong, renewalDate, runRenewal, seedStorage } from '../data/storage'

export const SCENARIOS = [
  { id: 'active', label: 'Active user', color: '#17b26a', desc: 'Onboarding complete, device assigned and activated.' },
  { id: 'reserved', label: 'Device reserved', color: '#f7ce46', desc: 'Profiling done, device reserved and held for 72 hours, not yet activated.' },
  { id: 'reservationExpired', label: 'Reservation expired', color: '#f79009', desc: 'The 72-hour hold ended before activation. Activation is subject to stock.' },
  { id: 'eligibilityExpired', label: 'Eligibility expired', color: '#f04438', desc: 'No activation within 30 days of the first eligibility check. Must run eligibility again.' },
  { id: 'new', label: 'New user', color: '#98a2b3', desc: 'Account created, profiling not yet completed.' },
]

/** Floating control to preview the five customer scenarios. */
export default function DemoSwitcher() {
  const { scenario, setScenario, reset } = useApp()
  const toast = useToast()
  const navigate = useNavigate()
  const { pathname } = useLocation()
  const ref = useRef(null)
  const [open, toggle, close] = useToggle()
  const current = SCENARIOS.find((s) => s.id === scenario) || SCENARIOS[0]
  if (pathname === '/logged-out') return null
  return (
    <div className="demo">
      <button ref={ref} className="demo-pill" onClick={toggle} aria-expanded={open} aria-label="Switch preview scenario">
        <FlaskConical size={14} />
        <span className="d-dot" style={{ background: current.color }} />
        <span className="d-label">{current.label}</span>
      </button>
      <Popover anchorRef={ref} open={open} onClose={close} align="left" className="demo-panel">
        <div className="demo-head">
          <strong>Preview scenario</strong>
          Switch between customer states to preview each experience.
        </div>
        {SCENARIOS.map((s) => (
          <button
            key={s.id}
            className={`demo-opt ${s.id === scenario ? 'on' : ''}`}
            onClick={() => {
              setScenario(s.id)
              close()
              toast(`Previewing: ${s.label}`, { type: 'info' })
              if (pathname.startsWith('/get-started') || pathname === '/about') navigate('/dashboard')
            }}
          >
            <span className="d-dot" style={{ background: s.color }} />
            <span>
              <b>{s.label}</b>
              <small>{s.desc}</small>
            </span>
          </button>
        ))}
        {scenario === 'active' && <StoragePreview />}
        <div className="menu-sep" />
        <button
          className="menu-item"
          onClick={() => {
            reset()
            close()
            navigate('/dashboard')
            toast('Demo data reset', { type: 'info' })
          }}
        >
          <RotateCcw size={14} /> Reset demo data
        </button>
      </Popover>
    </div>
  )
}

/** Storage preview: customer state, company settings and the outcome of the next payment */
function StoragePreview() {
  const { storage: st, setStorage, cards, addNotification } = useApp()
  const toast = useToast()
  const reseed = (patch) => setStorage(seedStorage({ who: st.who, offers: st.offers, annualOff: st.annualOff, next: st.next, ...patch }))
  const field = (label, value, options, onChange) => (
    <label className="demo-field">
      <span>{label}</span>
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {options.map(([k, l]) => (
          <option key={k} value={k}>
            {l}
          </option>
        ))}
      </select>
    </label>
  )
  const when = st.sub && st.sub.status !== 'ended' ? renewalDate(st) : null
  const jump = () => {
    const card = cards.find((c) => c.isDefault) || cards[0]
    const { next, event, rec } = runRenewal(st, card?.last4)
    setStorage(next)
    const s = next.sub
    if (event === 'renewed') addNotification({ tone: 'success', icon: 'database', cat: 'Storage', title: 'Storage subscription renewed', body: `${naira(rec.cost)} was paid for ${rec.gb} GB. It renews again on ${fmtLong(s.renew)}.`, action: { label: 'View storage', to: '/storage' } })
    else if (event === 'failed') addNotification({ tone: 'danger', icon: 'card', cat: 'Storage', title: 'Storage renewal failed', body: `We could not take ${naira(rec.cost)} for your ${rec.gb} GB plan. Pay by ${fmtLong(s.grace)} to keep it.`, action: { label: 'Pay now', to: '/storage' } })
    else addNotification({ tone: 'info', icon: 'database', cat: 'Storage', title: 'Storage subscription ended', body: `Your ${s.gb} GB plan has ended. Your files are safe. Renew to keep saving new ones.`, action: { label: 'Renew', to: '/storage' } })
    toast(`It is now ${fmtLong(next.clock)}`, { type: 'info' })
  }
  return (
    <>
      <div className="menu-sep" />
      <div className="demo-head" style={{ border: 0, marginBottom: 0, paddingBottom: 4 }}>
        <strong>Storage preview</strong>
        Customer state, company settings and the next payment result.
      </div>
      <div className="demo-fields">
        {field('Customer', st.who, CUSTOMER_STATES, (v) => reseed({ who: v }))}
        {field('Next payment', st.next, OUTCOMES, (v) => setStorage((x) => ({ ...x, next: v })))}
        {field('Offers', st.offers, [['both', 'One-off and subscription'], ['once', 'One-off only'], ['sub', 'Subscription only']], (v) => reseed({ offers: v }))}
        {field('Annual discount', String(st.annualOff), [['0', 'None'], ['10', '10%'], ['15', '15%']], (v) => reseed({ annualOff: Number(v) }))}
      </div>
      {when && (
        <button className="menu-item" onClick={jump}>
          <CalendarClock size={14} /> Go to {fmtLong(when)} ({st.sub.status === 'missed' ? 'grace ends' : 'renewal'})
        </button>
      )}
    </>
  )
}
