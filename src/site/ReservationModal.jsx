import { MessageCircle, Smartphone, UserCheck, CreditCard, Clock } from 'lucide-react'
import { Modal, SuccessBadge } from '../components/UI'
import { RODIALL_DEVICES, STORES, USER, agentCallLabel, collectByLabel, naira } from '../data/mock'

/**
 * "You're All Set!" (pickup) / "Delivery Requested!" (home delivery).
 * `expired`: the 72-hour hold has ended (Reservation Expired). The device is no longer held, so the modal shows
 * where to activate (subject to stock) and no collection date, as the requirement specifies.
 */
export function ReservationModal({ open, onClose, reservation, onDone, expired = false }) {
  if (!open || !reservation) return null
  const device = RODIALL_DEVICES.find((d) => d.id === reservation.deviceId) || RODIALL_DEVICES[0]
  const store = STORES.find((s) => s.id === reservation.storeId) || STORES[0]
  const pickup = reservation.method === 'pickup'
  const price = naira(device.price)

  const storeHours = store.hours.replace('09AM', '9AM').replace('06PM', '6PM')
  const storeAddress = store.address.replace(/\.$/, '').replace('Nakawa Division', 'Nakawa, Division')
  const tiles = expired
    ? [
        ['Reservation code', reservation.code],
        ['Device', device.name],
        ['Activation store', store.name],
        ['Opening hours', storeHours],
        ['Store address', storeAddress],
        ['Amount payable at the store', price],
      ]
    : pickup
    ? [
        ['Reservation code', reservation.code],
        ['Pickup store', store.name],
        ['Collect by', collectByLabel(reservation.createdAt)],
        ['Opening hours', storeHours],
        ['Pickup Address', storeAddress],
        ['Amount payable at the store', price],
      ]
    : [
        ['Reservation code', reservation.code],
        ['Device', device.name],
        ['Deliver to', reservation.address],
        ['Agent call by', agentCallLabel(reservation.createdAt)],
        ['Agent calls', USER.phone],
        ['Pay on delivery', price],
      ]

  const directions = () => {
    window.open(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(store.address)}`, '_blank', 'noopener')
  }

  return (
    <Modal open onClose={onClose} className="rd-modal rd-success force-light" width={480}>
      <div className="rds-head">
        {expired ? (
          <span className="rds-alert" aria-hidden="true">
            <Clock size={30} strokeWidth={2} />
          </span>
        ) : (
          <SuccessBadge size={88} confetti />
        )}
        <h2>{expired ? 'Your reservation has expired' : pickup ? 'You’re All Set!' : 'Delivery Requested!'}</h2>
        {expired ? (
          <p>Activation is now subject to stock. Please visit your activation agent.</p>
        ) : pickup ? (
          <p>
            Your {device.name} is reserved. Pick it up at
            <br />
            the store below.
          </p>
        ) : (
          <>
            <p>Your {device.name} is reserved for home delivery.</p>
            <p>
              An activation agent will reach out within 24 hours. They’ll call {USER.phone} to schedule delivery and activation at your
              home.
            </p>
          </>
        )}
      </div>
      {!expired && (
        <div className="rds-sms">
          <MessageCircle size={12} />
          SMS sent to {USER.phone} with your {pickup ? 'store location and activation details' : 'delivery request details'}
        </div>
      )}
      <div className="rds-grid">
        {tiles.map(([k, v]) => (
          <div className="rds-tile" key={k}>
            <span>{k}</span>
            <strong>{v}</strong>
          </div>
        ))}
      </div>
      <div className="rds-bring">
        <h4>{pickup || expired ? 'What to bring to store' : 'What to have ready'}</h4>
        <ul>
          <li>
            <Smartphone size={12} /> This phone ({USER.phone}) to receive activation code
          </li>
          <li>
            <UserCheck size={12} /> Valid government-issued ID
          </li>
          <li>
            <CreditCard size={12} /> {price} by cash, card or bank transfer
          </li>
        </ul>
      </div>
      <div className="rds-divider" />
      <div className={`rds-actions ${pickup || expired ? '' : 'single'}`}>
        {(pickup || expired) && (
          <button className="rd-btn rd-btn-outline" onClick={directions}>
            Get Directions
          </button>
        )}
        <button className="rd-btn rd-btn-primary" onClick={onDone || onClose}>
          Done
        </button>
      </div>
    </Modal>
  )
}
