import { RotateCcw, SlidersHorizontal } from 'lucide-react'
import type { CSSProperties } from 'react'
import type { SoundDef, TweakValues } from '../audio/sounds'
import { defaultTweaks } from '../audio/sounds'
import { PREVIEW_SECONDS } from '../audio/engine'

interface Props {
  /** The sound these controls shape: the playing one, or the one Play will start. */
  sound: SoundDef | null
  playing: boolean
  /** Playing only as a short preview of a slider change. */
  previewing: boolean
  /** A slider or Reset is being touched (a user gesture, used to unlock audio). */
  onInteractStart: () => void
  values: TweakValues
  onChange: (index: 0 | 1, value: number) => void
  onReset: () => void
}

export function SoundControls({ sound, playing, previewing, onInteractStart, values, onChange, onReset }: Props) {
  if (!sound) {
    return (
      <section className="glass flex items-center gap-3 rounded-[2rem] px-5 py-4">
        <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-ink/10">
          <SlidersHorizontal className="h-4 w-4 text-accent" strokeWidth={2.4} />
        </span>
        <p className="text-sm font-semibold text-ink/55">
          Pick a sound above, then fine-tune it here.
        </p>
      </section>
    )
  }

  const [c1, c2] = sound.colors
  const Icon = sound.icon
  const style = { '--c1': c1, '--c2': c2 } as CSSProperties
  const defaults = defaultTweaks(sound.id)
  const changed = values.some((v, i) => Math.abs(v - defaults[i]) > 0.005)

  return (
    <section style={style} aria-label={`${sound.name} sound controls`} className="glass rounded-[2rem] p-5">
      <header className="flex items-center gap-3">
        <span
          className="grid h-9 w-9 shrink-0 place-items-center rounded-full"
          style={{ background: 'radial-gradient(circle at 30% 25%, #fff 0%, var(--c1) 38%, var(--c2) 100%)' }}
        >
          <Icon className="h-4 w-4 text-night-900/80" strokeWidth={2.4} />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-bold tracking-[0.18em] text-ink/45 uppercase">
            {previewing ? 'Previewing' : playing ? 'Shaping now' : 'Next play'}
          </p>
          <h3 className="truncate text-[15px] leading-tight font-extrabold">{sound.name}</h3>
        </div>
        <button
          type="button"
          onClick={onReset}
          onPointerDown={onInteractStart}
          disabled={!changed}
          className="flex h-8 items-center gap-1.5 rounded-full bg-ink/[0.07] px-3 text-xs font-bold text-ink/70 transition-all duration-300 hover:bg-ink/[0.12] active:scale-95 disabled:opacity-0"
        >
          <RotateCcw className="h-3.5 w-3.5" strokeWidth={2.4} />
          Reset
        </button>
      </header>

      <p className="mt-2.5 text-xs leading-snug font-semibold text-ink/50">
        {sound.about}
        {!playing && <> Moving a slider plays a {PREVIEW_SECONDS}-second preview.</>}
      </p>

      <div className="mt-4 flex flex-col gap-4">
        {sound.controls.map((control, i) => {
          const value = values[i]
          const id = `tweak-${sound.id}-${i}`
          return (
            <div key={id}>
              <label htmlFor={id} className="mb-2 block text-sm font-extrabold text-ink/85">
                {control.label}
              </label>
              <input
                id={id}
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={value}
                aria-valuetext={`${Math.round(value * 100)}% towards ${control.high}`}
                onChange={(e) => onChange(i as 0 | 1, Number(e.target.value))}
                onPointerDown={onInteractStart}
                onKeyDown={onInteractStart}
                className="range w-full"
                style={{ '--val': `${value * 100}%` } as CSSProperties}
              />
              <div className="mt-1.5 flex justify-between text-[11px] font-semibold text-ink/40">
                <span>{control.low}</span>
                <span>{control.high}</span>
              </div>
            </div>
          )
        })}
      </div>
    </section>
  )
}
