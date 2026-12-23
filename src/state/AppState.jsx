import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react'
import { CircleCheck, CircleX, Info, X } from 'lucide-react'
import { DEFAULT_CARDS, DEFAULT_RESERVATION, seedNotifications } from '../data/mock'
import { STORAGE_VERSION, seedStorage } from '../data/storage'

/**
 * scenario:
 *  - 'active'             : onboarding complete, device assigned & activated (full dashboard)
 *  - 'reserved'           : eligibility run, device reserved and held for 72 hours, not yet activated
 *  - 'reservationExpired' : the 72-hour hold ended without activation; activation is subject to stock
 *  - 'eligibilityExpired' : 30 days since the first eligibility run with no activation; must run eligibility again
 *  - 'new'                : account created, eligibility (profiling) not yet run
 */
const KEY = 'rodiall-app-state-v1'

function load() {
  try {
    const raw = localStorage.getItem(KEY)
    if (raw) return JSON.parse(raw)
  } catch {
    /* ignore */
  }
  return null
}

function initial() {
  const saved = load()
  const base = {
    scenario: 'active',
    reservation: null,
    theme: 'light',
    cards: DEFAULT_CARDS,
    notifications: seedNotifications('active'),
    storage: seedStorage(), // storage purchases: one-off, subscription, history (see data/storage.js)
    passwordModified: '45 days ago',
    financing: null, // Rodiall Financing eligibility: null = pending, else { completedAt, answers }
    language: 'en', // preferred language for policy documents
  }
  if (saved && (!saved.storage || !Array.isArray(saved.storage.hist) || saved.storage.v !== STORAGE_VERSION)) delete saved.storage
  if (saved && saved.notifications?.some((n) => !n.at)) saved.notifications = seedNotifications(saved.scenario || 'active')
  return saved ? { ...base, ...saved } : base
}

const AppCtx = createContext(null)
const ToastCtx = createContext(null)

export function AppStateProvider({ children }) {
  const [state, setState] = useState(initial)

  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify(state))
    } catch {
      /* ignore */
    }
  }, [state])

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', state.theme)
  }, [state.theme])

  const api = useMemo(() => {
    const set = (patch) => setState((s) => ({ ...s, ...(typeof patch === 'function' ? patch(s) : patch) }))
    return {
      set,
      setScenario: (scenario, reservation) =>
        set((s) => {
          if (scenario === 'new') return { scenario, reservation: null, notifications: seedNotifications(scenario) }
          // A booking passed in (a real reservation) is kept as is. When previewing a status, the existing
          // booking (store, device, code) is re-timed so the status is consistent: Reserved = inside the
          // 72-hour hold, Reservation Expired = hold ended, Eligibility Expired = past the 30-day window.
          const daysAgo = { reserved: 0, reservationExpired: 4, eligibilityExpired: 35 }[scenario]
          const base = reservation || s.reservation || DEFAULT_RESERVATION
          const keepTiming = Boolean(reservation) || daysAgo === undefined
          const next = keepTiming ? base : { ...base, createdAt: new Date(Date.now() - daysAgo * 864e5).toISOString() }
          return { scenario, reservation: next, notifications: seedNotifications(scenario) }
        }),
      setStorage: (fn) => set((s) => ({ storage: typeof fn === 'function' ? fn(s.storage) : { ...s.storage, ...fn } })),
      toggleTheme: () => set((s) => ({ theme: s.theme === 'dark' ? 'light' : 'dark' })),
      addNotification: (n) =>
        set((s) => ({ notifications: [{ id: `x${Date.now()}`, at: new Date().toISOString(), read: false, ...n }, ...s.notifications] })),
      markRead: (id) => set((s) => ({ notifications: s.notifications.map((n) => (n.id === id ? { ...n, read: true } : n)) })),
      markAllRead: () => set((s) => ({ notifications: s.notifications.map((n) => ({ ...n, read: true })) })),
      removeNotification: (id) => set((s) => ({ notifications: s.notifications.filter((n) => n.id !== id) })),
      reset: () => {
        try {
          localStorage.removeItem(KEY)
        } catch {
          /* ignore */
        }
        setState({
          scenario: 'active',
          reservation: null,
          theme: 'light',
          cards: DEFAULT_CARDS,
          notifications: seedNotifications('active'),
          storage: seedStorage(),
          passwordModified: '45 days ago',
          financing: null,
          language: 'en',
        })
      },
    }
  }, [])

  const value = useMemo(() => ({ ...state, ...api, unread: state.notifications.filter((n) => !n.read).length }), [state, api])
  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>
}

export const useApp = () => useContext(AppCtx)

// ---------- Toasts ----------
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idRef = useRef(0)
  const dismiss = useCallback((id) => setToasts((t) => t.filter((x) => x.id !== id)), [])
  const toast = useCallback(
    (title, opts = {}) => {
      const id = ++idRef.current
      setToasts((t) => [...t, { id, title, type: opts.type || 'success', msg: opts.msg }])
      setTimeout(() => dismiss(id), opts.duration || 3200)
    },
    [dismiss],
  )
  return (
    <ToastCtx.Provider value={toast}>
      {children}
      <div className="toasts force-light-if-site" role="status" aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} className={`toast ${t.type}`}>
            <span className="t-ic">
              {t.type === 'success' ? <CircleCheck size={14} /> : t.type === 'error' ? <CircleX size={14} /> : <Info size={14} />}
            </span>
            <div style={{ flex: 1 }}>
              <div className="t-title">{t.title}</div>
              {t.msg && <div className="t-msg">{t.msg}</div>}
            </div>
            <button className="icon-btn" style={{ width: 20, height: 20 }} onClick={() => dismiss(t.id)} aria-label="Dismiss">
              <X size={12} />
            </button>
          </div>
        ))}
      </div>
    </ToastCtx.Provider>
  )
}
export const useToast = () => useContext(ToastCtx)
