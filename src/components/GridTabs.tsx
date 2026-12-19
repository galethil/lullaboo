import { AudioLines, Music } from 'lucide-react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'
import type { Tab } from '../audio/sounds'

interface Props {
  value: Tab
  onChange: (tab: Tab) => void
  /** Tab holding the sound that is playing right now, marked with a dot. */
  playingIn: Tab | null
}

const TABS: { id: Tab; label: string; Icon: typeof Music }[] = [
  { id: 'sound', label: 'Sounds', Icon: AudioLines },
  { id: 'song', label: 'Lullabies', Icon: Music },
]

export function GridTabs({ value, onChange, playingIn }: Props) {
  return (
    <div
      role="tablist"
      aria-label="Sound type"
      className="glass relative grid grid-cols-2 rounded-full p-1"
      {...{ [NO_AUTOSTART_ATTR]: '' }}
    >
      {/* sliding highlight */}
      <span
        aria-hidden
        className="absolute inset-y-1 left-1 w-[calc(50%-0.25rem)] rounded-full bg-gradient-to-br from-pink-200 via-violet-200 to-sky-200 shadow-[0_8px_24px_-8px_rgba(196,181,253,0.9)] transition-transform duration-300 ease-out"
        style={{ transform: value === 'song' ? 'translateX(100%)' : 'none' }}
      />
      {TABS.map(({ id, label, Icon }) => {
        const selected = id === value
        return (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={selected}
            aria-controls="sound-grid"
            onClick={() => onChange(id)}
            className={`relative flex h-10 items-center justify-center gap-2 rounded-full text-sm font-extrabold transition-colors duration-300 ${
              selected ? 'text-night-900' : 'text-white/65 hover:text-white'
            }`}
          >
            <Icon className="h-4 w-4" strokeWidth={2.6} />
            {label}
            {playingIn === id && !selected && (
              <>
                <span aria-hidden className="h-1.5 w-1.5 animate-pulse rounded-full bg-pink-300" />
                <span className="sr-only">(playing)</span>
              </>
            )}
          </button>
        )
      })}
    </div>
  )
}
