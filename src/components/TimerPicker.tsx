import { Hourglass } from 'lucide-react'
import { TIMER_FADE_SECONDS } from '../audio/engine'
import { formatMinutes } from '../lib/format'

const OPTIONS = [0, 15, 30, 45, 60, 90, 120, 180]

interface Props {
  value: number
  onChange: (minutes: number) => void
}

export function TimerPicker({ value, onChange }: Props) {
  return (
    <section className="glass rounded-[2rem] p-5">
      <header className="mb-3.5 flex items-center justify-between">
        <h3 className="flex items-center gap-2 text-[15px] font-extrabold">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-violet-200 to-pink-200">
            <Hourglass className="h-3.5 w-3.5 text-night-900" strokeWidth={2.6} />
          </span>
          Sleep timer
        </h3>
        <span className="text-xs font-semibold text-white/45">
          {value ? `gentle ${TIMER_FADE_SECONDS / 60} min fade at the end` : 'plays all night'}
        </span>
      </header>
      <div role="radiogroup" aria-label="Sleep timer" className="grid grid-cols-4 gap-2">
        {OPTIONS.map((m) => {
          const selected = m === value
          return (
            <button
              key={m}
              type="button"
              role="radio"
              aria-checked={selected}
              onClick={() => onChange(m)}
              className={`h-11 rounded-2xl text-sm font-extrabold transition-all duration-300 active:scale-95 ${
                selected
                  ? 'bg-gradient-to-br from-pink-200 via-violet-200 to-sky-200 text-night-900 shadow-[0_8px_24px_-8px_rgba(196,181,253,0.9)]'
                  : 'bg-white/[0.06] text-white/70 hover:bg-white/[0.1]'
              }`}
            >
              {m === 0 ? 'Off' : formatMinutes(m)}
            </button>
          )
        })}
      </div>
    </section>
  )
}
