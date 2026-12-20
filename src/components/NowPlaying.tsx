import { Heart, Moon, Play, Square, Sunset } from 'lucide-react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'
import type { CSSProperties } from 'react'
import { MANUAL_FADE_SECONDS, type EngineState } from '../audio/engine'
import { SOUNDS_BY_ID, type SoundId } from '../audio/sounds'
import { formatClock } from '../lib/format'
import { AutostartToggle } from './AutostartToggle'

interface Props {
  state: EngineState
  now: number
  onFadeOut: () => void
  onStopNow: () => void
  /** Replay the last-used sound with the saved settings. */
  onPlay: () => void
  onAutostartChange: (on: boolean) => void
  onToggleFavorite: (id: SoundId) => void
}

const R = 46
const CIRC = 2 * Math.PI * R

export function NowPlaying({ state, now, onFadeOut, onStopNow, onPlay, onAutostartChange, onToggleFavorite }: Props) {
  const {
    status,
    soundId,
    fadeEndsAt,
    fadeSeconds,
    fadeFromTimer,
    timerEndsAt,
    timerMinutes,
    pendingStart,
    lastSoundId,
    previewing,
  } = state
  const sound = soundId ? SOUNDS_BY_ID[soundId] : null
  const active = status !== 'idle' && sound
  // A preview counts as playing, but Play (rather than Fade out) keeps it going.
  const playingForReal = active && !previewing
  const fading = status === 'fading'
  // Autostart was blocked by the browser: invite a tap to begin.
  const pending = !active && pendingStart ? SOUNDS_BY_ID[pendingStart] : null
  const shown = active ? sound : pending
  // When idle, tint the card with the last-used sound that "Play" will start.
  const last = !active && !pending && lastSoundId ? SOUNDS_BY_ID[lastSoundId] : null
  const [c1, c2] = (shown ?? last)?.colors ?? ['#c4b5fd', '#f9a8d4']
  const Icon = shown?.icon ?? Moon
  // The heart applies to the selected sound: playing, about to start, or what Play will start.
  const selected = shown ?? last
  const favorite = selected ? state.favorites.includes(selected.id) : false

  // Ring progress: remaining share of the fade, or of the sleep timer.
  let progress = 0
  if (fading && fadeEndsAt && fadeSeconds) {
    progress = Math.max(0, (fadeEndsAt - now) / (fadeSeconds * 1000))
  } else if (status === 'playing' && timerEndsAt && timerMinutes) {
    progress = Math.max(0, (timerEndsAt - now) / (timerMinutes * 60_000))
  }
  const showRing = Boolean(active && (fading || timerEndsAt))

  let title = 'Ready to snooze'
  let subtitle = last ? `Press play for ${last.name}` : 'Tap a sound below to start'
  if (pending) {
    title = 'Tap to start'
    subtitle = `${pending.name} is ready to play`
  } else if (active && sound) {
    title = sound.name
    if (previewing) {
      subtitle = 'Preview · press play to keep it on'
    } else if (fading && fadeEndsAt) {
      subtitle = `${fadeFromTimer ? 'Drifting off' : 'Fading out'} · ${formatClock(fadeEndsAt - now)}`
    } else if (timerEndsAt) {
      subtitle = `Sleep timer · ${formatClock(timerEndsAt - now)}`
    } else {
      subtitle = 'Playing until you stop it'
    }
  }

  const style = { '--c1': c1, '--c2': c2 } as CSSProperties

  return (
    <section style={style} className="glass relative overflow-hidden rounded-[2rem] p-5">
      {/* tint wash */}
      <div
        className={`pointer-events-none absolute -top-16 -left-10 h-48 w-48 rounded-full blur-3xl transition-all duration-[2000ms] ${
          active ? 'opacity-40' : 'opacity-15'
        }`}
        style={{ background: 'var(--c1)' }}
      />

      <div className="relative flex items-center gap-4">
        {/* Orb with progress ring */}
        <div className="relative h-[84px] w-[84px] shrink-0">
          <svg viewBox="0 0 100 100" className="absolute inset-0 -rotate-90">
            <defs>
              <linearGradient id="ring" x1="0" y1="0" x2="1" y2="1">
                <stop offset="0%" stopColor={c1} />
                <stop offset="100%" stopColor={c2} />
              </linearGradient>
            </defs>
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              strokeWidth="4"
              style={{ stroke: 'color-mix(in srgb, var(--color-ink) 10%, transparent)' }}
            />
            <circle
              cx="50"
              cy="50"
              r={R}
              fill="none"
              stroke="url(#ring)"
              strokeWidth="4"
              strokeLinecap="round"
              strokeDasharray={CIRC}
              strokeDashoffset={CIRC * (1 - progress)}
              className="transition-[stroke-dashoffset,opacity] duration-300 ease-linear"
              style={{ opacity: showRing ? 1 : 0 }}
            />
          </svg>
          {pending && (
            <>
              <span className="animate-ripple absolute inset-[10px] rounded-full" style={{ background: 'var(--c2)' }} />
              <span
                className="animate-ripple absolute inset-[10px] rounded-full"
                style={{ background: 'var(--c1)', animationDelay: '1.4s' }}
              />
            </>
          )}
          {/* Tapping the orb of the playing sound stops it, like Stop now. */}
          <button
            type="button"
            onClick={onStopNow}
            disabled={!active}
            aria-label={active ? `Stop ${sound.name}` : undefined}
            aria-hidden={!active}
            tabIndex={active ? 0 : -1}
            title={active ? 'Tap to stop' : undefined}
            className={`absolute inset-[10px] grid place-items-center rounded-full transition-all duration-1000 active:scale-95 disabled:cursor-default ${
              active && !fading ? 'animate-breathe' : ''
            }`}
            style={{
              background: 'radial-gradient(circle at 30% 25%, #fff 0%, var(--c1) 38%, var(--c2) 100%)',
              boxShadow: active ? '0 0 40px -6px var(--c2)' : '0 0 24px -10px var(--c2)',
              opacity: fading ? 0.35 + 0.65 * progress : active || pending ? 1 : 0.75,
            }}
          >
            <Icon className="h-7 w-7 text-night-900/80" strokeWidth={2.2} />
          </button>
        </div>

        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2">
            <p className="truncate text-[11px] font-bold tracking-[0.18em] text-ink/45 uppercase">
              {active ? (previewing ? 'Preview' : fading ? 'Fading' : 'Now playing') : pending ? 'Ready' : 'Lullaboo'}
            </p>
            <AutostartToggle
              checked={state.autostart}
              lastSoundId={state.lastSoundId}
              onChange={onAutostartChange}
            />
          </div>
          <h2 className="truncate text-2xl font-black tracking-tight">{title}</h2>
          <p className="mt-0.5 text-sm font-semibold text-ink/60 tabular-nums">{subtitle}</p>
          {active && <Equalizer paused={fading} />}
        </div>
      </div>

      <div className="relative mt-5 grid grid-cols-[1fr_1fr_auto] gap-2.5">
        {playingForReal ? (
          <button
            type="button"
            onClick={onFadeOut}
            title={`Fade out over ${MANUAL_FADE_SECONDS} seconds`}
            disabled={fading && !fadeFromTimer}
            className="relative flex h-14 items-center justify-center gap-2 overflow-hidden rounded-2xl px-2 font-extrabold whitespace-nowrap text-night-900 transition-all duration-300 active:scale-[0.97] disabled:opacity-35"
            style={{
              background: 'linear-gradient(120deg, var(--c1), var(--c2))',
              boxShadow: '0 10px 30px -10px var(--c2)',
            }}
          >
            {fading && !fadeFromTimer && (
              <span
                className="absolute inset-y-0 right-0 bg-night-900/25 transition-[width] duration-300 ease-linear"
                style={{ width: `${(1 - progress) * 100}%` }}
              />
            )}
            <Sunset className="relative h-5 w-5" strokeWidth={2.4} />
            <span className="relative">
              {fading && !fadeFromTimer ? (
                'Fading…'
              ) : (
                <>
                  Fade out<span className="hidden min-[440px]:inline"> · {MANUAL_FADE_SECONDS}s</span>
                </>
              )}
            </span>
          </button>
        ) : (
          <button
            type="button"
            onClick={onPlay}
            disabled={!pending && !last}
            aria-label={pending || last ? `Play ${(pending ?? last)!.name}` : 'Play'}
            className="relative flex h-14 items-center justify-center gap-2 overflow-hidden rounded-2xl px-2 font-extrabold whitespace-nowrap text-night-900 transition-all duration-300 active:scale-[0.97] disabled:opacity-35"
            style={{
              background: 'linear-gradient(120deg, var(--c1), var(--c2))',
              boxShadow: pending || last ? '0 10px 30px -10px var(--c2)' : undefined,
            }}
          >
            <Play className="h-5 w-5 fill-current" strokeWidth={2.4} />
            Play
          </button>
        )}
        <button
          type="button"
          onClick={onStopNow}
          disabled={!active}
          className="flex h-14 items-center justify-center gap-2 rounded-2xl border px-2 whitespace-nowrap border-ink/15 bg-ink/[0.07] font-extrabold text-ink transition-all duration-300 hover:bg-ink/[0.12] active:scale-[0.97] disabled:opacity-35"
        >
          <Square className="h-4 w-4 fill-current" strokeWidth={2.4} />
          Stop now
        </button>
        <button
          type="button"
          onClick={() => selected && onToggleFavorite(selected.id)}
          disabled={!selected}
          aria-pressed={favorite}
          aria-label={
            selected
              ? favorite
                ? `Remove ${selected.name} from favorites`
                : `Add ${selected.name} to favorites`
              : 'Favorite'
          }
          title={favorite ? 'Remove from favorites' : 'Add to favorites (moves it to the top)'}
          {...{ [NO_AUTOSTART_ATTR]: '' }}
          className="grid h-14 w-12 place-items-center rounded-2xl border border-ink/15 bg-ink/[0.07] transition-all duration-300 hover:bg-ink/[0.12] active:scale-90 disabled:opacity-35"
        >
          <Heart
            className={`h-5 w-5 transition-all duration-300 ${
              favorite ? 'scale-110 fill-heart text-heart drop-shadow-[0_0_8px_rgba(249,168,212,0.8)]' : 'text-ink'
            }`}
            strokeWidth={2.4}
          />
        </button>
      </div>
    </section>
  )
}

function Equalizer({ paused }: { paused: boolean }) {
  return (
    <div className="mt-2 flex h-4 items-end gap-[3px]" aria-hidden>
      {[0.9, 0.5, 1, 0.65, 0.8, 0.45, 0.95].map((h, i) => (
        <span
          key={i}
          className="w-[3px] origin-bottom rounded-full transition-transform duration-1000"
          style={{
            height: `${h * 100}%`,
            background: 'linear-gradient(to top, var(--c2), var(--c1))',
            animation: paused ? 'none' : `eq 1.${4 + i}s ease-in-out ${i * 0.13}s infinite alternate`,
            transform: paused ? 'scaleY(0.25)' : undefined,
          }}
        />
      ))}
    </div>
  )
}
