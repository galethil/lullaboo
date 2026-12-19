import { useMemo } from 'react'

interface Props {
  /** Tint colours of the active sound; null when idle. */
  tint: [string, string] | null
  dimmed: boolean
}

function seeded(seed: number) {
  return () => {
    seed = (seed * 16807) % 2147483647
    return (seed - 1) / 2147483646
  }
}

export function NightSky({ tint, dimmed }: Props) {
  const stars = useMemo(() => {
    const rnd = seeded(42)
    return Array.from({ length: 70 }, () => ({
      left: rnd() * 100,
      top: rnd() * 75,
      size: 1 + rnd() * 2.2,
      delay: rnd() * 6,
      duration: 3 + rnd() * 4,
    }))
  }, [])

  const [c1, c2] = tint ?? ['#a78bfa', '#f472b6']

  return (
    <div
      aria-hidden
      className="pointer-events-none fixed inset-0 overflow-hidden transition-opacity duration-[3000ms]"
      style={{ opacity: dimmed ? 0.55 : 1 }}
    >
      {/* Base gradient */}
      <div className="absolute inset-0 bg-[radial-gradient(120%_80%_at_50%_0%,#1f1660_0%,#0d0830_45%,#07041c_100%)]" />

      {/* Aurora blobs, tinted by the playing sound */}
      <div
        className="animate-drift absolute -top-1/4 -left-1/4 h-[70vmax] w-[70vmax] rounded-full opacity-35 blur-[90px] transition-[background-color] duration-[2500ms]"
        style={{ backgroundColor: c1 }}
      />
      <div
        className="animate-drift absolute top-1/3 -right-1/3 h-[60vmax] w-[60vmax] rounded-full opacity-25 blur-[100px] transition-[background-color] duration-[2500ms]"
        style={{ backgroundColor: c2, animationDelay: '-9s', animationDuration: '34s' }}
      />
      <div
        className="animate-drift absolute -bottom-1/3 left-0 h-[55vmax] w-[55vmax] rounded-full bg-indigo-600 opacity-30 blur-[110px]"
        style={{ animationDelay: '-17s', animationDuration: '40s' }}
      />

      {/* Stars */}
      {stars.map((s, i) => (
        <span
          key={i}
          className="animate-twinkle absolute rounded-full bg-white"
          style={{
            left: `${s.left}%`,
            top: `${s.top}%`,
            width: s.size,
            height: s.size,
            animationDelay: `${s.delay}s`,
            animationDuration: `${s.duration}s`,
            boxShadow: s.size > 2.4 ? '0 0 6px 1px rgb(255 255 255 / 0.7)' : undefined,
          }}
        />
      ))}

      {/* Crescent moon */}
      <div className="animate-float absolute top-[max(1.5rem,env(safe-area-inset-top))] right-6 h-20 w-20 sm:right-[12%] sm:h-24 sm:w-24">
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
      </div>

      {/* Drifting clouds */}
      <Cloud className="top-[18%] w-44 opacity-[0.07]" delay="-20s" duration="110s" />
      <Cloud className="top-[42%] w-64 opacity-[0.05]" delay="-70s" duration="150s" />

      {/* Bottom haze for legibility */}
      <div className="absolute inset-x-0 bottom-0 h-1/3 bg-gradient-to-t from-night-950/90 to-transparent" />
    </div>
  )
}

function Cloud({ className, delay, duration }: { className: string; delay: string; duration: string }) {
  return (
    <svg
      viewBox="0 0 200 80"
      className={`animate-cloud absolute left-0 ${className}`}
      style={{ animationDelay: delay, animationDuration: duration }}
    >
      <path
        fill="white"
        d="M40 70c-20 0-34-12-34-27s14-26 31-26c5-10 17-17 31-17 17 0 31 10 34 24 4-2 9-3 14-3 18 0 32 11 32 25s-14 24-32 24H40z"
      />
    </svg>
  )
}
