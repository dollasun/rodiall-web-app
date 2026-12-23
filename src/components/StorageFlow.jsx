import { createContext, useContext, useEffect, useId, useRef, useState } from 'react'
import { ArrowLeftRight, Clock, Copy, CreditCard, Ellipsis, FileDown, Hash, Landmark, Lock, WifiOff, X } from 'lucide-react'
import { Modal, ModalHeader, StatusBadge, SuccessBadge, Switch } from './UI'
import { CardGlyph, MomoGlyph } from './CheckoutModal'
import { useApp, useToast } from '../state/AppState'
import { USER, naira } from '../data/mock'
import { downloadReceipt } from '../data/utils'
import {
  MERCHANT,
  addTerm,
  buildItem,
  cycleWord,
  fmtLong,
  fmtTable,
  isCurrent,
  itemTitle,
  leftGb,
  purpose,
  quote,
  receiptRows,
  renewItem,
  settlePayment,
  subDetailRows,
  subStatus,
} from '../data/storage'

/**
 * Storage purchase flow shared by Storage, Purchase History and Dashboard:
 * confirm (Paystack: saved card or other options / MoMo) -> Paystack page -> confirming -> receipt.
 * Also the purchase details sheet and the auto renew switch (which may need a card added on Paystack).
 */
const Ctx = createContext(null)
export const useStorageFlow = () => useContext(Ctx)

const TERMS = 'Storage is added once your payment is confirmed. Payments are not refundable.'
const NEW_CARD = { first4: '4084', last4: '4081' } // the card a customer adds on Paystack in this demo
const PS_WAYS = [
  ['card', CreditCard, 'Pay with card'],
  ['transfer', ArrowLeftRight, 'Pay with bank transfer'],
  ['bank', Landmark, 'Pay with bank'],
  ['ussd', Hash, 'Pay with USSD'],
]
const OUTCOME = {
  Successful: { tone: 'ok', title: 'Payment successful', text: (h, left, it) =>
      // an upgrade replaces the plan, so only the difference is added; say what the plan is now
      it?.kind === 'upgrade' ? `You are now on the ${h.gb} GB ${cycleWord(h.cy)} plan. You have ${left} GB left.` : `${h.gb} GB added. You now have ${left} GB left.` },
  Failed: { tone: 'err', icon: X, title: 'Payment failed', text: () => 'No storage was added. Try again, or pay another way.' },
  Pending: { tone: 'warn', icon: Clock, title: 'Still confirming', text: () => 'We will notify you. You do not need to pay again.' },
  'Waiting for phone': { tone: 'warn', icon: WifiOff, title: 'Paid, but your phone is offline', text: (h) => `Connect it to the internet to get your ${h.gb} GB.` },
}

/** The item to buy again from a record (null when there is nothing sensible to retry) */
export function retryItem(st, h) {
  if (h.mode === 'once') return { mode: 'once', kind: 'once', gb: h.gb, ...quote(h.gb) }
  const it = buildItem(st, { tab: 'sub', size: h.gb, cy: h.cy })
  if (it.kind === 'current') return st.sub?.status === 'missed' ? renewItem(st) : null
  return it.kind === 'downgrade' ? null : it
}

export function StorageFlowProvider({ children }) {
  const app = useApp()
  const { storage, cards, set, setStorage, addNotification } = app
  const toast = useToast()
  const [co, setCo] = useState(null) // checkout: { it, step, method, auto, by, failed, rec, left }
  const [detailId, setDetailId] = useState(null)
  const timer = useRef(0)
  const appRef = useRef(app)
  const coRef = useRef(co)
  useEffect(() => {
    appRef.current = app
    coRef.current = co
  })
  useEffect(() => () => clearTimeout(timer.current), [])

  const card = cards.find((c) => c.isDefault) || cards[0] || null

  const openCheckout = (it) => {
    setDetailId(null)
    setCo({ it, step: 'confirm', method: card ? 'saved' : 'paystack', auto: true, failed: false })
  }
  const closeCheckout = () => {
    clearTimeout(timer.current)
    setCo(null)
  }

  // A card used on Paystack is saved for next time (shows in Settings › My Cards)
  const saveNewCard = () => {
    set((s) =>
      s.cards.some((c) => c.last4 === NEW_CARD.last4)
        ? {}
        : { cards: [...s.cards, { id: `c${Date.now()}`, ...NEW_CARD, name: USER.fullName, brand: 'Mastercard', isDefault: s.cards.length === 0 }] },
    )
    return NEW_CARD.last4
  }

  const notify = (h, next, kind) => {
    const sub = h.mode === 'sub'
    const what = purpose(h)
    if (h.status === 'Successful') {
      const tail = sub ? (next.sub?.auto ? `It renews on ${fmtLong(next.sub.renew)}.` : `It ends on ${fmtLong(next.sub.renew)}.`) : 'One-off storage does not expire.'
      addNotification({ tone: 'success', icon: 'database', cat: 'Storage', title: kind === 'upgrade' ? 'Storage plan upgraded' : sub ? 'Storage subscription active' : 'Storage purchase successful', body: `${kind === 'upgrade' ? `You are now on the ${h.gb} GB ${cycleWord(h.cy)} plan.` : `${h.gb} GB has been added to your phone.`} ${tail}`, action: { label: 'View storage', to: '/storage' } })
    } else if (h.status === 'Failed') {
      addNotification({ tone: 'danger', icon: 'card', cat: 'Storage', title: 'Storage payment failed', body: `Your payment of ${naira(h.cost)} for ${what} did not go through. No storage was added.`, action: { label: 'Try again', to: '/storage' } })
    } else {
      addNotification({ tone: 'warning', icon: 'clock', cat: 'Storage', title: 'Storage payment is being confirmed', body: `We are confirming your payment of ${naira(h.cost)} for ${what}. You do not need to pay again.`, action: { label: 'View payments', to: '/purchase-history?tab=payments' } })
    }
  }

  const settle = (by) => {
    setCo((c) => ({ ...c, step: 'busy', by }))
    clearTimeout(timer.current)
    timer.current = setTimeout(() => {
      const c = coRef.current
      const a = appRef.current
      if (!c) return
      const st = a.storage
      const result = st.next === 'fail' && c.failed ? 'ok' : st.next
      const saved = a.cards.find((x) => x.isDefault) || a.cards[0]
      let last4
      if (by === 'card') last4 = c.method === 'saved' && saved ? saved.last4 : result === 'fail' ? NEW_CARD.last4 : saveNewCard()
      const { next, rec } = settlePayment(st, c.it, { by, last4, auto: c.auto, result })
      setStorage(next)
      notify(rec, next, c.it.kind)
      setCo({ ...c, by, step: 'done', rec, failed: result === 'fail', left: leftGb(next) })
    }, 1700)
  }

  const pay = () => {
    if (co.method === 'saved') settle('card')
    else if (co.method === 'momo') settle('momo')
    else setCo((c) => ({ ...c, method: 'paystack', step: 'secure' }))
  }

  const setAuto = (on) => {
    const s = storage.sub
    if (!s) return
    if (on) {
      if (s.by !== 'momo' && !card) {
        setCo({ step: 'add' })
        return
      }
      const by = s.by === 'momo' ? 'momo' : 'card'
      setStorage((st) => ({ ...st, sub: { ...st.sub, auto: true, by } }))
      toast('Auto renew is on', { msg: by === 'momo' ? `You approve the payment on MoMo on ${fmtLong(s.renew)}.` : `Card ending ${card.last4} pays on ${fmtLong(s.renew)}.` })
    } else {
      setStorage((st) => {
        const rest = { ...st.sub, auto: false }
        delete rest.next
        return { ...st, sub: rest }
      })
      toast('Auto renew is off', { type: 'info', msg: `You keep ${s.gb} GB until ${fmtLong(s.renew)}. No files are deleted.` })
    }
  }

  const cardAdded = () => {
    const last4 = saveNewCard()
    setCo(null)
    setStorage((st) => ({ ...st, sub: { ...st.sub, auto: true, by: 'card' } }))
    toast('Auto renew is on', { msg: `Card ending ${last4} pays on ${fmtLong(storage.sub.renew)}.` })
  }

  const value = { openCheckout, openDetails: setDetailId, setAuto }
  const detail = detailId ? storage.hist.find((h) => h.id === detailId) : null

  return (
    <Ctx.Provider value={value}>
      {children}
      {co && (co.step === 'add' ? <PaystackPage add onBack={closeCheckout} onAdded={cardAdded} /> : <CheckoutSheet co={co} setCo={setCo} card={card} st={storage} onClose={closeCheckout} onPay={pay} onPaystack={settle} />)}
      {detail && !co && <DetailsSheet h={detail} st={storage} onClose={() => setDetailId(null)} onAuto={setAuto} onRetry={openCheckout} />}
    </Ctx.Provider>
  )
}

/* ---------------- checkout ---------------- */
function CheckoutSheet({ co, setCo, card, st, onClose, onPay, onPaystack }) {
  const hid = useId()
  const { it, step } = co
  if (step === 'secure') return <PaystackPage amount={it.cost} onBack={() => setCo((c) => ({ ...c, step: 'confirm' }))} onPick={onPaystack} />

  if (step === 'busy') {
    const momo = co.by === 'momo'
    return (
      <Modal open width={440} labelledBy={hid} dismissable={false}>
        <ModalHeader title={momo ? 'Pay with MoMo' : 'Confirming Payment'} id={hid} />
        <div className="modal-body st-busy" role="status">
          <span className="st-spin" aria-hidden="true" />
          <b>{momo ? 'Approve on your phone' : 'Confirming your payment'}</b>
          <p>{momo ? `Enter your MoMo PIN on ${USER.primaryPhone} to pay ${naira(it.cost)}.` : 'This takes a few seconds.'}</p>
        </div>
      </Modal>
    )
  }

  if (step === 'done') {
    const h = co.rec
    const o = OUTCOME[h.status]
    const bad = h.status === 'Failed'
    const Icon = o.icon
    return (
      <Modal open onClose={onClose} width={460} labelledBy={hid}>
        <ModalHeader title={bad ? 'Payment' : 'Receipt'} onClose={onClose} id={hid} />
        <div className="modal-body">
          <div className="st-outcome" role="status">
            {o.tone === 'ok' ? <SuccessBadge size={88} /> : <span className={`st-badge ${o.tone}`}><Icon size={26} /></span>}
            <h3>{o.title}</h3>
            <p>{o.text(h, co.left, co.it)}</p>
            {!bad && <strong className="st-amt">{naira(h.cost)}</strong>}
          </div>
          {bad ? (
            <div className="modal-actions">
              <button className="btn btn-ghost btn-lg" onClick={() => setCo((c) => ({ ...c, step: 'confirm', method: ['saved', 'momo'].includes(c.method) ? c.method : 'paystack' }))}>
                Pay another way
              </button>
              <button className="btn btn-primary btn-lg" onClick={onPay}>
                Try again
              </button>
            </div>
          ) : (
            <>
              <Facts st={st} h={h} status={h.status} />
              <button className="btn btn-primary btn-lg btn-block" onClick={onClose}>
                Done
              </button>
            </>
          )}
        </div>
      </Modal>
    )
  }

  // confirm
  const sub = it.mode === 'sub'
  const ps = co.method !== 'momo'
  const renewOn = addTerm(st.clock, it.cy)
  const setMethod = (method) => setCo((c) => ({ ...c, method }))
  const autoText = !co.auto
    ? `Ends ${fmtLong(renewOn)}. You will not be charged again.`
    : co.method === 'paystack'
      ? `Renews ${fmtLong(renewOn)} if you pay by card. If not, we will remind you to pay.`
      : `${naira(it.cost)} on ${fmtLong(renewOn)}, then every ${it.cy === 'y' ? 'year' : 'month'}. ${co.method === 'momo' ? 'You approve each one on MoMo.' : 'Turn off anytime.'}`
  const rows = [
    ['Plan', sub ? (it.cy === 'y' ? 'Annual subscription' : 'Monthly subscription') : 'One-off storage'],
    ['Size', `${it.gb} GB`],
    ...(sub ? [] : [[`Subtotal (${naira(1000)} per GB)`, naira(it.full)]]),
    ...(it.off ? [[sub ? `Annual discount (${it.off}%)` : `Discount (${it.off}%)`, <span key="d" className="st-good">-{naira(it.full - it.cost)}</span>]] : []),
    ...(sub ? [['Billed for', it.cy === 'y' ? '12 months' : '1 month'], [co.auto ? 'Next renewal' : 'Ends', fmtLong(renewOn)]] : [['Validity', 'Does not expire']]),
    ['Date', fmtTable(st.clock)],
  ]

  return (
    <Modal open onClose={onClose} width={460} labelledBy={hid}>
      <ModalHeader title={sub ? 'Confirm Subscription' : 'Confirm Purchase'} onClose={onClose} id={hid} />
      <div className="modal-body">
        <div>
          <div className="modal-section-label">{itemTitle(st, it)}</div>
          <div className="detail-box">
            {rows.map(([k, v]) => (
              <div className="detail-row" key={k}>
                <span className="k">{k}</span>
                <span className="v">{v}</span>
              </div>
            ))}
            <div className="detail-row st-total">
              <span className="k">{sub ? 'Pay today' : 'Total'}</span>
              <span className="v">{naira(it.cost)}</span>
            </div>
          </div>
        </div>

        <div>
          <div className="modal-section-label">Payment Method</div>
          <div className="pay-options" role="radiogroup" aria-label="Pay with">
            <button type="button" role="radio" aria-checked={ps} className={`pay-option ${ps ? 'selected' : ''}`} onClick={() => setMethod(card ? 'saved' : 'paystack')}>
              <CardGlyph />
              <span className="po-label">Paystack</span>
              <span className={`radio ${ps ? 'on' : ''}`} />
            </button>
            <button type="button" role="radio" aria-checked={!ps} className={`pay-option ${!ps ? 'selected' : ''}`} onClick={() => setMethod('momo')}>
              <MomoGlyph />
              <span className="po-label">MoMo from MTN</span>
              <span className={`radio ${!ps ? 'on' : ''}`} />
            </button>
          </div>
          {ps ? (
            card ? (
              <div className="ps-ways" role="radiogroup" aria-label="Pay with Paystack">
                <PsWay on={co.method === 'saved'} onClick={() => setMethod('saved')} icon={<CreditCard size={16} />} title={`Card ending ${card.last4}`} sub="Saved on Paystack" />
                <PsWay on={co.method === 'paystack'} onClick={() => setMethod('paystack')} icon={<Ellipsis size={16} />} title="Other Paystack options" sub="New card, bank transfer, bank or USSD" />
              </div>
            ) : (
              <p className="pay-hint">You choose card, bank transfer, bank or USSD on Paystack.</p>
            )
          ) : (
            <p className="pay-hint">We send a request to {USER.primaryPhone}. Approve it with your MoMo PIN.</p>
          )}
        </div>

        {sub && (
          <div className="st-auto">
            <div>
              <b>Auto renew</b>
              <small>{autoText}</small>
            </div>
            <Switch on={co.auto} onChange={(v) => setCo((c) => ({ ...c, auto: v }))} label="Auto renew" />
          </div>
        )}

        <p className="st-terms">
          {it.kind === 'upgrade' ? `This replaces your ${st.sub.gb} GB ${cycleWord(st.sub.cy)} plan and starts today. ` : ''}
          {TERMS}
        </p>

        <div className="modal-actions">
          <button className="btn btn-ghost btn-lg" onClick={onClose}>
            Cancel
          </button>
          <button className="btn btn-primary btn-lg" onClick={onPay}>
            Pay {naira(it.cost)}
          </button>
        </div>
      </div>
    </Modal>
  )
}

function PsWay({ on, onClick, icon, title, sub }) {
  return (
    <button type="button" role="radio" aria-checked={on} className={`ps-way ${on ? 'selected' : ''}`} onClick={onClick}>
      <span className="ps-ic">{icon}</span>
      <span className="ps-t">
        <b>{title}</b>
        <small>{sub}</small>
      </span>
      <span className={`radio ${on ? 'on' : ''}`} />
    </button>
  )
}

/** Stand-in for Paystack's own checkout page (pay) or card form (add a card for auto renew). */
function PaystackPage({ add, amount, onBack, onPick, onAdded }) {
  const hid = useId()
  return (
    <Modal open width={460} labelledBy={hid} dismissable={false}>
      <ModalHeader
        title={
          <span className="st-lock">
            <Lock size={14} /> Secure Payment
          </span>
        }
        id={hid}
      />
      <div className="modal-body">
        <div className="ps-page">
          {add ? (
            <>
              <b className="ps-h">Paystack opens here</b>
              <span className="ps-k">Add a card so your subscription renews automatically.</span>
            </>
          ) : (
            <>
              <span className="ps-k">Paystack opens here for</span>
              <strong className="ps-amt">{naira(amount)}</strong>
              <span className="ps-k">to {MERCHANT}</span>
              <div className="ps-list">
                {PS_WAYS.map(([k, Icon, label]) => (
                  <button key={k} type="button" onClick={() => onPick(k)}>
                    <Icon size={16} />
                    {label}
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <p className="st-terms center">Prototype stand-in for Paystack&apos;s own page. No real payment is made.</p>
        <div className="modal-actions" style={add ? undefined : { gridTemplateColumns: '1fr' }}>
          <button className="btn btn-ghost btn-lg" onClick={onBack}>
            {add ? 'Cancel' : 'Back'}
          </button>
          {add && (
            <button className="btn btn-primary btn-lg" onClick={onAdded}>
              Card added
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}

/* ---------------- receipt facts + details ---------------- */
function Facts({ st, h, status, rows }) {
  const toast = useToast()
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(h.id)
      toast('Purchase ID copied')
    } catch {
      toast('Press and hold the ID to copy it', { type: 'info' })
    }
  }
  return (
    <div className="detail-box">
      {(rows || receiptRows(st, h)).map(([k, v]) => (
        <div className="detail-row" key={k}>
          <span className="k">{k}</span>
          {k === 'Purchase ID' ? (
            <span className="v st-id">
              <span>{v}</span>
              <button type="button" className="st-copy" onClick={copy} aria-label="Copy purchase ID" title="Copy purchase ID">
                <Copy size={13} />
              </button>
            </span>
          ) : (
            <span className="v">{v}</span>
          )}
        </div>
      ))}
      <div className="detail-row">
        <span className="k">Status</span>
        <span className="v">
          <StatusBadge status={status} />
        </span>
      </div>
    </div>
  )
}

function DetailsSheet({ h, st, onClose, onAuto, onRetry }) {
  const hid = useId()
  const toast = useToast()
  const status = h.mode === 'sub' ? subStatus(st, h) : h.status
  const live = isCurrent(st, h) && st.sub.status === 'active'
  const retry = h.status === 'Failed' || status === 'Payment due' ? (status === 'Payment due' ? renewItem(st) : retryItem(st, h)) : null
  return (
    <Modal open onClose={onClose} width={460} labelledBy={hid}>
      <ModalHeader title={h.mode === 'sub' ? 'Subscription Details' : 'Purchase Details'} onClose={onClose} id={hid} />
      <div className="modal-body">
        <div className="st-outcome compact">
          <strong className="st-amt">{naira(h.cost)}</strong>
          <p>{purpose(h)} · {fmtLong(h.date)}</p>
        </div>
        {live && (
          <div className="st-auto">
            <div>
              <b>Auto renew</b>
              <small>{st.sub.auto ? `Renews ${fmtLong(st.sub.renew)} with ${st.sub.by === 'momo' ? 'MoMo' : 'your card'}.` : `You keep ${st.sub.gb} GB until ${fmtLong(st.sub.renew)}. No files are deleted.`}</small>
            </div>
            <Switch on={st.sub.auto} onChange={onAuto} label="Auto renew" />
          </div>
        )}
        <Facts st={st} h={h} status={status} rows={h.mode === 'sub' ? subDetailRows(st, h) : undefined} />
        <div className="modal-actions">
          <button className="btn btn-ghost btn-lg" onClick={onClose}>
            Close
          </button>
          {retry ? (
            <button className="btn btn-primary btn-lg" onClick={() => onRetry(retry)}>
              {status === 'Payment due' ? 'Pay now' : 'Try again'}
            </button>
          ) : h.status === 'Successful' ? (
            <button
              className="btn btn-primary btn-lg"
              onClick={() => {
                downloadReceipt({ ref: h.id }, [...(h.mode === 'sub' ? subDetailRows(st, h) : receiptRows(st, h)), ['Status', status]])
                toast('Receipt downloaded')
              }}
            >
              <FileDown size={15} /> Download receipt
            </button>
          ) : (
            <button className="btn btn-primary btn-lg" onClick={onClose}>
              Done
            </button>
          )}
        </div>
      </div>
    </Modal>
  )
}
