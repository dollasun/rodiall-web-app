import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Smartphone, Clock, UserRoundPen, Receipt, Database, Ticket, CalendarClock, MapPin, ArrowRight, CircleAlert, CalendarX2, Store } from 'lucide-react'
import { EmptyState, Steps } from './UI'
import { ReservationModal } from '../site/ReservationModal'
import { useApp } from '../state/AppState'
import { NOTICES, RODIALL_DEVICES, STORES, agentCallLabel, collectByLabel } from '../data/mock'

/*
 * Pre-activation customers, by portal phase (requirement: "Device Reservation Expiry and Re-eligibility"):
 *  - Phase 2, device activation: 'reserved' and 'reservationExpired' (same prompt, plus a notice once the hold ends)
 *  - Phase 1, run eligibility:   'new' and 'eligibilityExpired' (the run-eligibility prompt comes back)
 */
const ACTIVATION_PHASE = ['reserved', 'reservationExpired']

const COPY = {
  reserved: {
    dashboard: {
      title: 'No device assigned to you yet',
      text: (d) =>
        `Your ${d.device} has been reserved ${d.pickup ? `for pickup at ${d.store}` : 'for home delivery'}. Complete device activation to unlock your full dashboard.`,
      icon: <Smartphone size={30} strokeWidth={1.6} />,
    },
    history: {
      title: 'No purchase history yet',
      text: () => 'No device has been assigned to you yet. Your subscriptions and payments will appear here once your device is activated.',
      icon: <Receipt size={30} strokeWidth={1.6} />,
    },
    storage: {
      title: 'Storage is not available yet',
      text: () => 'No device has been assigned to you yet. Fractional storage becomes available as soon as your reserved device is activated.',
      icon: <Database size={30} strokeWidth={1.6} />,
    },
  },
  reservationExpired: {
    dashboard: {
      title: 'No device assigned to you yet',
      text: (d) => `Your approval for the ${d.device} still stands. Visit ${d.store} to activate your device. Your full dashboard unlocks once it is activated.`,
      icon: <Smartphone size={30} strokeWidth={1.6} />,
    },
    history: {
      title: 'No purchase history yet',
      text: () => 'No device has been assigned to you yet. Your subscriptions and payments will appear here once your device is activated.',
      icon: <Receipt size={30} strokeWidth={1.6} />,
    },
    storage: {
      title: 'Storage is not available yet',
      text: () => 'No device has been assigned to you yet. Fractional storage becomes available as soon as your device is activated.',
      icon: <Database size={30} strokeWidth={1.6} />,
    },
  },
  new: {
    cta: 'Complete Profiling',
    dashboard: {
      title: 'Your dashboard is empty',
      text: () => 'Complete your profiling to see devices matched to how you use your phone, then reserve your device. It only takes two quick questions.',
      icon: <UserRoundPen size={30} strokeWidth={1.6} />,
    },
    history: {
      title: 'No purchase history yet',
      text: () => 'You haven’t made any purchases yet. Your subscriptions and payments will appear here.',
      icon: <Receipt size={30} strokeWidth={1.6} />,
    },
    storage: {
      title: 'Complete your profiling',
      text: () => 'Complete your profiling to see devices and reserve one. Fractional storage becomes available once your device is activated.',
      icon: <Database size={30} strokeWidth={1.6} />,
    },
  },
  eligibilityExpired: {
    cta: 'Check Eligibility',
    dashboard: {
      title: 'Your eligibility has expired',
      text: () => 'Run eligibility again to reserve a device. Eligibility lasts 30 days from your first check, and no device was activated in that time.',
      icon: <CalendarX2 size={30} strokeWidth={1.6} />,
    },
    history: {
      title: 'No purchase history yet',
      text: () => 'You haven’t made any purchases yet. Your subscriptions and payments will appear here.',
      icon: <Receipt size={30} strokeWidth={1.6} />,
    },
    storage: {
      title: 'Your eligibility has expired',
      text: () => 'Run eligibility again to reserve a device. Fractional storage becomes available once your device is activated.',
      icon: <Database size={30} strokeWidth={1.6} />,
    },
  },
}

/** Notice shown with the activation prompt once the 72-hour hold has ended. No date or time, by requirement. */
export function ScenarioNotice({ text }) {
  return (
    <div className="scenario-notice" role="status">
      <span className="sn-ic" aria-hidden="true">
        <CircleAlert size={17} />
      </span>
      <p>{text}</p>
    </div>
  )
}

export function ScenarioEmpty({ area, compact }) {
  const { scenario, reservation } = useApp()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const copy = COPY[scenario]?.[area]
  if (!copy) return null

  if (ACTIVATION_PHASE.includes(scenario)) {
    const expired = scenario === 'reservationExpired'
    const r = reservation
    const device = RODIALL_DEVICES.find((d) => d.id === r?.deviceId) || RODIALL_DEVICES[0]
    const store = STORES.find((s) => s.id === r?.storeId) || STORES[0]
    const pickup = r?.method !== 'delivery'
    return (
      <>
        {expired && <ScenarioNotice text={NOTICES.reservationExpired} />}
        <EmptyState
          compact={compact}
          icon={copy.icon}
          mini={<Clock size={14} />}
          title={copy.title}
          text={copy.text({ device: device.name, store: store.name, pickup })}
          action={
            <button className="btn btn-primary btn-lg" onClick={() => setOpen(true)}>
              Go for Device Activation <ArrowRight size={15} />
            </button>
          }
        >
          {area === 'dashboard' && (
            <>
              <div className="empty-meta">
                <span className="empty-chip">
                  <Ticket size={14} /> Reservation code <b>{r?.code}</b>
                </span>
                {expired ? (
                  <span className="empty-chip">
                    <Store size={14} /> Activation store <b>{store.name}</b>
                  </span>
                ) : (
                  <span className="empty-chip">
                    {pickup ? <MapPin size={14} /> : <CalendarClock size={14} />}
                    {pickup ? 'Collect by' : 'Agent call by'} <b>{pickup ? collectByLabel(r?.createdAt) : agentCallLabel(r?.createdAt)}</b>
                  </span>
                )}
              </div>
              <Steps steps={['Account created', 'Profiling', 'Device reserved', 'Activation']} current={3} />
            </>
          )}
        </EmptyState>
        <ReservationModal open={open} reservation={r} expired={expired} onClose={() => setOpen(false)} onDone={() => setOpen(false)} />
      </>
    )
  }

  // Run-eligibility phase: new customers, and customers whose 30-day eligibility has expired
  const showCta = area !== 'history'
  return (
    <EmptyState
      compact={compact}
      icon={copy.icon}
      title={copy.title}
      text={copy.text()}
      action={
        showCta ? (
          <button className="btn btn-primary btn-lg" onClick={() => navigate('/get-started')}>
            {COPY[scenario].cta} <ArrowRight size={15} />
          </button>
        ) : null
      }
    >
      {area === 'dashboard' && <Steps steps={['Account created', 'Profiling', 'Reserve device', 'Activation']} current={1} />}
    </EmptyState>
  )
}
