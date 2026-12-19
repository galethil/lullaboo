import { Sparkles } from 'lucide-react'
import { engine } from './audio/engine'
import { SOUNDS, SOUNDS_BY_ID } from './audio/sounds'
import { AutostartToggle } from './components/AutostartToggle'
import { NightSky } from './components/NightSky'
import { NowPlaying } from './components/NowPlaying'
import { SoundTile } from './components/SoundTile'
import { TimerPicker } from './components/TimerPicker'
import { VolumeControl } from './components/VolumeControl'
import { useEngine } from './hooks/useEngine'
import { useNow } from './hooks/useNow'
import { greeting } from './lib/format'

export default function App() {
  const state = useEngine()
  const ticking = state.status !== 'idle' && Boolean(state.fadeEndsAt || state.timerEndsAt)
  const now = useNow(ticking)
  const activeSound = state.status !== 'idle' && state.soundId ? SOUNDS_BY_ID[state.soundId] : null

  return (
    <>
      <NightSky tint={activeSound?.colors ?? null} dimmed={state.status === 'fading'} />

      <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:max-w-lg">
        <header className="animate-fade-in px-1 pt-2 pb-1">
          <p className="flex items-center gap-1.5 text-xs font-bold tracking-[0.2em] text-pink-200/70 uppercase">
            <Sparkles className="h-3.5 w-3.5" strokeWidth={2.4} />
            {greeting()}
          </p>
          <h1 className="text-gradient mt-1 text-[2.6rem] leading-none font-black tracking-tight">
            Lullaboo
          </h1>
          <p className="mt-1.5 text-sm font-semibold text-white/50">Sweet dreams, little one</p>
          <AutostartToggle
            checked={state.autostart}
            lastSoundId={state.lastSoundId}
            onChange={(on) => engine.setAutostart(on)}
          />
        </header>

        <NowPlaying
          state={state}
          now={now}
          onFadeOut={() => engine.fadeOut()}
          onStopNow={() => engine.stopNow()}
        />

        <section aria-label="Sounds" className="grid grid-cols-3 gap-3">
          {SOUNDS.map((sound, i) => (
            <SoundTile
              key={sound.id}
              index={i}
              sound={sound}
              active={activeSound?.id === sound.id}
              fading={state.status === 'fading'}
              loading={state.loadingId === sound.id}
              onSelect={() => void engine.play(sound.id)}
            />
          ))}
        </section>

        <TimerPicker value={state.timerMinutes} onChange={(m) => engine.setTimerMinutes(m)} />
        <VolumeControl value={state.volume} onChange={(v) => engine.setVolume(v)} />

        <footer className="mt-auto pt-2 text-center text-[11px] font-semibold text-white/30">
          Works offline · Sounds are generated on your device
        </footer>
      </main>
    </>
  )
}
