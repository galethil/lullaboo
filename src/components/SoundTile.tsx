import { Heart, LoaderCircle } from 'lucide-react'
import { useState, type CSSProperties } from 'react'
import type { SoundDef } from '../audio/sounds'

interface Props {
  sound: SoundDef
  active: boolean
  /** Last-used sound (shown with a thin border while nothing is playing). */
  lastUsed: boolean
  fading: boolean
  loading: boolean
  favorite: boolean
  index: number
  onSelect: () => void
}

export function SoundTile({ sound, active, lastUsed, fading, loading, favorite, index, onSelect }: Props) {
  // Play the entrance animation once. Without this, Chrome replays it whenever
  // React moves the tile in the DOM (e.g. a favorite jumping to the top).
  const [entered, setEntered] = useState(false)
  const [c1, c2] = sound.colors
  const Icon = sound.icon
  const style = {
    '--c1': c1,
    '--c2': c2,
    animationDelay: `${index * 45}ms`,
  } as CSSProperties

  return (
    <button
      type="button"
      onClick={onSelect}
      aria-pressed={active}
      aria-label={`${sound.name}${favorite ? ' (favorite)' : ''}${active ? ' (playing)' : lastUsed ? ' (last used)' : ''}`}
      style={style}
      onAnimationEnd={(e) => e.target === e.currentTarget && setEntered(true)}
      className={`group relative rounded-[1.75rem] p-px text-left transition-transform duration-300 active:scale-95 ${
        entered ? '' : 'animate-fade-in'
      }`}
    >
      {/* Gradient border + glow when active */}
      <span
        className={`absolute inset-0 rounded-[1.75rem] transition-opacity duration-700 ${
          active ? 'opacity-100' : 'opacity-0'
        }`}
        style={{
          background: 'linear-gradient(140deg, var(--c1), var(--c2))',
          boxShadow: '0 0 34px -4px var(--c2), 0 0 70px -20px var(--c1)',
        }}
      />
      <span
        className={`relative flex aspect-[4/5] flex-col items-center justify-center gap-2.5 overflow-hidden rounded-[calc(1.75rem-1px)] px-2 transition-colors duration-500 ${
          active ? 'bg-night-900/85' : 'glass group-hover:bg-white/10'
        }`}
        style={
          lastUsed
            ? {
                outline: '1.5px solid color-mix(in srgb, var(--c2) 75%, transparent)',
                outlineOffset: '-1.5px',
              }
            : undefined
        }
      >
        {favorite && (
          <Heart
            aria-hidden
            className="absolute top-2.5 right-2.5 z-10 h-3.5 w-3.5 fill-pink-300 text-pink-300"
            strokeWidth={2.4}
          />
        )}

        {/* soft inner tint */}
        <span
          className={`absolute inset-0 transition-opacity duration-700 ${active ? 'opacity-30' : 'opacity-0 group-hover:opacity-10'}`}
          style={{ background: 'radial-gradient(90% 70% at 50% 25%, var(--c1), transparent 70%)' }}
        />

        <span className={`relative grid place-items-center ${active && !fading ? 'animate-breathe' : ''}`}>
          {active && (
            <>
              <span
                className="animate-ripple absolute inset-0 rounded-full"
                style={{ background: 'var(--c2)' }}
              />
              <span
                className="animate-ripple absolute inset-0 rounded-full"
                style={{ background: 'var(--c1)', animationDelay: '1.4s' }}
              />
            </>
          )}
          <span
            className={`relative grid h-14 w-14 place-items-center rounded-full shadow-lg transition-all duration-500 sm:h-16 sm:w-16 ${
              active ? '' : 'opacity-85 saturate-[0.85] group-hover:opacity-100'
            }`}
            style={{
              background: 'radial-gradient(circle at 30% 25%, #fff 0%, var(--c1) 35%, var(--c2) 100%)',
              boxShadow: active ? '0 8px 30px -6px var(--c2)' : '0 6px 18px -8px var(--c2)',
            }}
          >
            {loading ? (
              <LoaderCircle className="h-6 w-6 animate-spin text-night-900/80" strokeWidth={2.4} />
            ) : (
              <Icon
                className={`h-6 w-6 text-night-900/80 sm:h-7 sm:w-7 ${active && sound.id === 'fan' && !fading ? 'animate-spin [animation-duration:3s]' : ''}`}
                strokeWidth={2.2}
              />
            )}
          </span>
        </span>

        <span className="relative text-center leading-tight">
          <span
            className={`block font-extrabold tracking-tight text-white ${
              sound.name.length > 10 ? 'text-[13px] leading-[1.15]' : 'text-[15px]'
            }`}
          >
            {sound.name}
          </span>
          <span className="block text-[11px] font-semibold text-white/45">{sound.hint}</span>
        </span>
      </span>
    </button>
  )
}
