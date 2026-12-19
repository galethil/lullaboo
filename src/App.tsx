import { Sparkles } from 'lucide-react'
import { useEffect, useState } from 'react'
import { engine, tweaksFor } from './audio/engine'
import { kindOf, SOUNDS_BY_ID, type Tab } from './audio/sounds'
import { GridTabs } from './components/GridTabs'
import { NightSky } from './components/NightSky'
import { NowPlaying } from './components/NowPlaying'
import { SoundControls } from './components/SoundControls'
import { SoundGrid } from './components/SoundGrid'
import { TimerPicker } from './components/TimerPicker'
import { useEngine } from './hooks/useEngine'
import { useNow } from './hooks/useNow'
import { greeting } from './lib/format'

const TAB_KEY = 'lullaboo:tab'

function loadTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'song' ? 'song' : 'sound'
  } catch {
    return 'sound'
  }
}

export default function App() {
  const [tab, setTab] = useState<Tab>(loadTab)
  useEffect(() => {
    try {
      localStorage.setItem(TAB_KEY, tab)
    } catch {
      /* private mode etc. */
    }
  }, [tab])
  const state = useEngine()
  const ticking = state.status !== 'idle' && Boolean(state.fadeEndsAt || state.timerEndsAt)
  const now = useNow(ticking)
  const activeSound = state.status !== 'idle' && state.soundId ? SOUNDS_BY_ID[state.soundId] : null
  // The controls shape the playing sound, or the one Play will start next.
  const nextId = state.pendingStart ?? state.lastSoundId
  const controlled = activeSound ?? (nextId ? SOUNDS_BY_ID[nextId] : null)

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
        </header>

        <NowPlaying
          state={state}
          now={now}
          onFadeOut={() => engine.fadeOut()}
          onStopNow={() => engine.stopNow()}
          onPlay={() => engine.replay()}
          onAutostartChange={(on) => engine.setAutostart(on)}
          onToggleFavorite={(id) => engine.toggleFavorite(id)}
        />

        <GridTabs value={tab} onChange={setTab} playingIn={activeSound ? kindOf(activeSound) : null} />
        <SoundGrid
          key={tab} // fresh grid (collapsed, entrance animation) per tab
          kind={tab}
          state={state}
          activeSound={activeSound}
          onSelect={(id) => void engine.play(id)}
        />

        <TimerPicker value={state.timerMinutes} onChange={(m) => engine.setTimerMinutes(m)} />
        <SoundControls
          sound={controlled}
          playing={Boolean(activeSound)}
          values={controlled ? tweaksFor(state.tweaks, controlled.id) : [0, 0]}
          onChange={(index, value) => controlled && engine.setTweak(controlled.id, index, value)}
          onReset={() => controlled && engine.resetTweaks(controlled.id)}
        />

        <footer className="mt-auto pt-2 text-center text-[11px] font-semibold text-white/30">
          Works offline · Sounds are generated on your device
        </footer>
      </main>
    </>
  )
}
