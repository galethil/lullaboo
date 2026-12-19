import { ChevronDown } from 'lucide-react'
import { useMemo, useRef, useState } from 'react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'
import type { EngineState } from '../audio/engine'
import { kindOf, SOUNDS, SOUNDS_BY_ID, type SoundDef, type SoundId, type Tab } from '../audio/sounds'
import { useFlip } from '../hooks/useFlip'
import { SoundTile } from './SoundTile'

/** Tiles shown before "Show more" (3 rows of 3). */
const COLLAPSED_COUNT = 9

interface Props {
  /** Which kind of tiles to show: ambient sounds or lullabies. */
  kind: Tab
  state: EngineState
  activeSound: SoundDef | null
  onSelect: (id: SoundId) => void
}

export function SoundGrid({ kind, state, activeSound, onSelect }: Props) {
  const [expanded, setExpanded] = useState(false)
  const gridRef = useRef<HTMLElement>(null)

  // Favorites first (most recently added on top), then the rest in their usual order.
  const ordered = useMemo(() => {
    const favs = state.favorites.map((id) => SOUNDS_BY_ID[id])
    const all = [...favs, ...SOUNDS.filter((s) => !state.favorites.includes(s.id))]
    return all.filter((s) => kindOf(s) === kind)
  }, [state.favorites, kind])
  const visible = expanded ? ordered : ordered.slice(0, COLLAPSED_COUNT)
  const hiddenCount = ordered.length - COLLAPSED_COUNT

  useFlip(gridRef, visible.map((s) => s.id).join())

  return (
    <div className="flex flex-col gap-3">
      <section
        ref={gridRef}
        id="sound-grid"
        role="tabpanel"
        aria-label={kind === 'song' ? 'Lullabies' : 'Sounds'}
        className="grid grid-cols-3 gap-3"
      >
        {visible.map((sound, i) => (
          <div key={sound.id} data-flip={sound.id} className="grid">
            <SoundTile
              index={i % COLLAPSED_COUNT} // stagger revealed tiles from the start too
              sound={sound}
              active={activeSound?.id === sound.id}
              lastUsed={!activeSound && state.lastSoundId === sound.id}
              fading={state.status === 'fading'}
              loading={state.loadingId === sound.id}
              favorite={state.favorites.includes(sound.id)}
              onSelect={() => onSelect(sound.id)}
            />
          </div>
        ))}
      </section>

      {hiddenCount > 0 && (
        <button
          type="button"
          onClick={() => setExpanded((e) => !e)}
          aria-expanded={expanded}
          aria-controls="sound-grid"
          {...{ [NO_AUTOSTART_ATTR]: '' }}
          className="mx-auto flex h-10 items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.06] px-5 text-sm font-extrabold text-white/75 transition-all duration-300 hover:bg-white/[0.1] active:scale-95"
        >
          {expanded ? 'Show less' : `Show ${hiddenCount} more`}
          <ChevronDown
            className={`h-4 w-4 transition-transform duration-300 ${expanded ? 'rotate-180' : ''}`}
            strokeWidth={2.6}
          />
        </button>
      )}
    </div>
  )
}
