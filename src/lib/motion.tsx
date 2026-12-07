import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ComponentProps,
  type ReactNode,
} from 'react'
import { useLocation } from 'react-router-dom'
import { BorderBeam, NumberTicker, Reveal } from 'fancy-ui-react'

/**
 * The motion budget.
 *
 * The design catalogue (`/design`) is allowed to be loud; every other page gets
 * the calm default — reveals and tickers, no ambient loops. The reader can
 * override the default in the header. The override is stored, because a
 * preference that resets on navigation is not a preference. Reduced-motion is
 * not an override: it wins, always.
 */
export type MotionMode = 'still' | 'calm' | 'full'

const STORAGE_KEY = 'isotope-pinbaal.motion'

type MotionState = {
  /** the mode actually in force */
  mode: MotionMode
  /** the default before any preference */
  auto: MotionMode
  /** null until the reader chooses */
  explicit: MotionMode | null
  setMode: (mode: MotionMode) => void
  /** true when the OS asks for reduced motion; it pins mode to "still" */
  reduced: boolean
}

const MotionContext = createContext<MotionState | null>(null)

function isMode(value: string | null): value is MotionMode {
  return value === 'still' || value === 'calm' || value === 'full'
}

export function MotionProvider({ children }: { children: ReactNode }) {
  const { pathname } = useLocation()

  const [explicit, setExplicit] = useState<MotionMode | null>(() => {
    if (typeof window === 'undefined') return null
    const stored = window.localStorage.getItem(STORAGE_KEY)
    return isMode(stored) ? stored : null
  })

  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches
  })

  useEffect(() => {
    if (!window.matchMedia) return
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = () => setReduced(query.matches)
    query.addEventListener('change', onChange)
    return () => query.removeEventListener('change', onChange)
  }, [])

  const auto = useMemo<MotionMode>(() => {
    const route = pathname.replace(/\/+$/, '') || '/'

    // The catalogue exists to show motion; it is the one page that is allowed
    // to be loud by default.
    if (route === '/design') return 'full'

    // Every other page gets the middle budget: reveals and tickers, no ambient
    // loops.
    return 'calm'
  }, [pathname])

  const setMode = useCallback((mode: MotionMode) => {
    setExplicit(mode)
    try {
      window.localStorage.setItem(STORAGE_KEY, mode)
    } catch {
      // Private browsing with storage disabled: the choice still applies this session.
    }
  }, [])

  const mode: MotionMode = reduced ? 'still' : (explicit ?? auto)

  return (
    <MotionContext.Provider value={{ mode, auto, explicit, setMode, reduced }}>
      {children}
    </MotionContext.Provider>
  )
}

export function useMotion(): MotionState {
  const state = useContext(MotionContext)
  if (!state) throw new Error('useMotion must be used inside <MotionProvider>')
  return state
}

/** A reveal that becomes a plain block when motion is off. */
export function MotionReveal({
  preset = 'fade-up',
  delay = 0,
  className,
  children,
}: {
  preset?: ComponentProps<typeof Reveal>['preset']
  delay?: number
  className?: string
  children: ReactNode
}) {
  const { mode } = useMotion()
  if (mode === 'still') return <div className={className}>{children}</div>
  return (
    <Reveal preset={preset} delay={delay} className={className}>
      {children}
    </Reveal>
  )
}

/** A border beam that simply is not there when motion is off. */
export function MotionBeam(props: ComponentProps<typeof BorderBeam>) {
  const { mode } = useMotion()
  if (mode === 'still') return null
  return <BorderBeam {...props} />
}

/**
 * A number that counts only when counting is welcome.
 *
 * The value is rendered into the server output before hydration. The animated
 * ticker starts from zero, so using it for an authoritative stat made the
 * no-script page claim `0` for every count. `animate` is therefore opt-in and
 * limited to catalogue samples; real facts stay in the rendered document.
 */
export function MotionTicker({
  value,
  duration = 1100,
  animate = false,
}: {
  value: number
  duration?: number
  animate?: boolean
}) {
  const { mode } = useMotion()
  const [canAnimate, setCanAnimate] = useState(false)

  useEffect(() => {
    setCanAnimate(animate && mode !== 'still')
  }, [animate, mode])

  if (!canAnimate) {
    return (
      <span
        className="number-ticker inline-block text-black tabular-nums dark:text-white"
        data-rendered-value={value}
      >
        {value}
      </span>
    )
  }

  return <NumberTicker value={value} duration={duration} />
}
