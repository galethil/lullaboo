import { useEffect, useMemo, useRef, type ReactNode } from 'react'
import type { Theme } from '../lib/theme'

interface Props {
  /** Tint colours of the active sound; null when idle. */
  tint: [string, string] | null
  dimmed: boolean
  theme: Theme
}

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

/** Sky backdrop per theme. */
const BASE: Record<Theme, string> = {
  night: 'radial-gradient(120% 80% at 50% 0%, #1f1660 0%, #0d0830 45%, #07041c 100%)',
  contrast: '#000',
  light: 'radial-gradient(120% 80% at 50% 0%, #fff7ed 0%, #fdf2f8 40%, #eef2ff 100%)',
}

/** How strongly the aurora blobs show, per theme. */
const AURORA: Record<Theme, number> = { night: 1, contrast: 0.35, light: 0.7 }

/**
 * Parallax: while the page scrolls, each layer moves up at a fraction of the
 * scroll speed (far layers slower), so the sky has depth behind the content.
 * Layers are taller than the screen so they never run out while scrolling.
 */
const SPEED = { aurora: 0.06, stars: 0.16, moon: 0.3, clouds: 0.42 }

export function NightSky({ tint, dimmed, theme }: Props) {
  const rootRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const root = rootRef.current
    if (!root || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    let frame = 0
    const update = () => {
      frame = 0
      root.style.setProperty('--sy', String(Math.max(0, window.scrollY)))
    }
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update)
    }
    update()
    window.addEventListener('scroll', onScroll, { passive: true })
    return () => {
      window.removeEventListener('scroll', onScroll)
      cancelAnimationFrame(frame)
    }
  }, [])

  const stars = useMemo(() => {
    const rnd = seeded(42)
    return Array.from({ length: 110 }, () => ({
      left: rnd() * 100,
      top: rnd() * 80,
      size: 1 + rnd() * 2.2,
      delay: rnd() * 6,
      duration: 3 + rnd() * 4,
    }))
  }, [])

  const [c1, c2] = tint ?? ['#a78bfa', '#f472b6']
  const aurora = AURORA[theme]
  const light = theme === 'light'

  return (
    <div
      ref={rootRef}
      aria-hidden
      className="pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-[3000ms]"
      style={{ opacity: dimmed ? 0.55 : 1 }}
    >
      {/* Base gradient */}
      <div className="absolute inset-0 transition-[background] duration-700" style={{ background: BASE[theme] }} />

      {/* Aurora blobs, tinted by the playing sound */}
      <Layer speed={SPEED.aurora}>
        <div
          className="animate-drift absolute -top-1/4 -left-1/4 h-[70vmax] w-[70vmax] rounded-full blur-[90px] transition-[background-color] duration-[2500ms]"
          style={{ backgroundColor: c1, opacity: 0.35 * aurora }}
        />
        <div
          className="animate-drift absolute top-1/4 -right-1/3 h-[60vmax] w-[60vmax] rounded-full blur-[100px] transition-[background-color] duration-[2500ms]"
          style={{ backgroundColor: c2, opacity: 0.25 * aurora, animationDelay: '-9s', animationDuration: '34s' }}
        />
        <div
          className="animate-drift absolute top-[55%] left-0 h-[55vmax] w-[55vmax] rounded-full blur-[110px]"
          style={{
            backgroundColor: light ? '#a5b4fc' : '#4f46e5',
            opacity: 0.3 * aurora,
            animationDelay: '-17s',
            animationDuration: '40s',
          }}
        />
      </Layer>

      {/* Stars (night skies only) */}
      {!light && (
        <Layer speed={SPEED.stars}>
          {stars.map((s, i) => (
            <span
              key={i}
              className="animate-twinkle absolute rounded-full"
              style={{
                left: `${s.left}%`,
                top: `${s.top}%`,
                width: s.size,
                height: s.size,
                background: '#fff',
                animationDelay: `${s.delay}s`,
                animationDuration: `${s.duration}s`,
                boxShadow: s.size > 2.4 ? '0 0 6px 1px rgb(255 255 255 / 0.7)' : undefined,
              }}
            />
          ))}
        </Layer>
      )}

      {/* Crescent moon, or a soft sun in the light theme */}
      <Layer speed={SPEED.moon}>
        <div className="animate-float absolute top-[max(1.5rem,env(safe-area-inset-top))] right-[4.25rem] h-20 w-20 sm:right-[12%] sm:h-24 sm:w-24">
          {light ? <Sun /> : <Moon />}
        </div>
      </Layer>

      {/* Drifting clouds */}
      {theme !== 'contrast' && (
        <Layer speed={SPEED.clouds}>
          <Cloud className="top-[18%] w-44" opacity={light ? 0.7 : 0.07} delay="-20s" duration="110s" />
          <Cloud className="top-[42%] w-64" opacity={light ? 0.55 : 0.05} delay="-70s" duration="150s" />
          <Cloud className="top-[75%] w-52" opacity={light ? 0.6 : 0.06} delay="-40s" duration="130s" />
        </Layer>
      )}

      {/* Bottom haze for legibility */}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-canvas/90 to-transparent" />
    </div>
  )
}

function Layer({ speed, children }: { speed: number; children: ReactNode }) {
  return (
    <div
      className="absolute inset-x-0 top-0 h-[180%] will-change-transform"
      style={{ transform: `translate3d(0, calc(var(--sy, 0) * ${-speed}px), 0)` }}
    >
      {children}
    </div>
  )
}

function Moon() {
  return (
    <>
      <div className="absolute inset-0 rounded-full bg-amber-100/30 blur-2xl" />
      <svg viewBox="0 0 100 100" className="relative h-full w-full drop-shadow-[0_0_18px_rgba(254,243,199,0.55)]">
        <defs>
          <linearGradient id="moon" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="100%" stopColor="#fde68a" />
          </linearGradient>
          <mask id="crescent">
            <rect width="100" height="100" fill="white" />
            <circle cx="66" cy="38" r="34" fill="black" />
          </mask>
        </defs>
        <circle cx="48" cy="52" r="38" fill="url(#moon)" mask="url(#crescent)" />
        <circle cx="30" cy="62" r="3.5" fill="#fcd34d" opacity="0.5" mask="url(#crescent)" />
        <circle cx="38" cy="78" r="2.5" fill="#fcd34d" opacity="0.45" mask="url(#crescent)" />
      </svg>
    </>
  )
}

function Sun() {
  return (
    <>
      <div className="absolute -inset-4 rounded-full bg-amber-200/60 blur-2xl" />
      <svg viewBox="0 0 100 100" className="relative h-full w-full drop-shadow-[0_0_22px_rgba(251,191,36,0.55)]">
        <defs>
          <radialGradient id="sun" cx="0.38" cy="0.35" r="0.7">
            <stop offset="0%" stopColor="#fffbeb" />
            <stop offset="55%" stopColor="#fde68a" />
            <stop offset="100%" stopColor="#fbbf24" />
          </radialGradient>
        </defs>
        <circle cx="50" cy="50" r="34" fill="url(#sun)" />
      </svg>
    </>
  )
}

interface CloudProps {
  className: string
  opacity: number
  delay: string
  duration: string
}

function Cloud({ className, opacity, delay, duration }: CloudProps) {
  return (
    <svg
      viewBox="0 0 200 80"
      className={`animate-cloud absolute left-0 transition-opacity duration-700 ${className}`}
      style={{ opacity, animationDelay: delay, animationDuration: duration }}
    >
      <path
        fill="white"
        d="M40 70c-20 0-34-12-34-27s14-26 31-26c5-10 17-17 31-17 17 0 31 10 34 24 4-2 9-3 14-3 18 0 32 11 32 25s-14 24-32 24H40z"
      />
    </svg>
  )
}
