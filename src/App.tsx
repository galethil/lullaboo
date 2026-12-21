import { AlarmClockCheck, AlarmClockOff, Sparkles } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { AUTOSTART_AFTER_MS } from './audio/autostart'
import { engine, tweaksFor } from './audio/engine'
import { kindOf, SOUNDS_BY_ID, type Tab } from './audio/sounds'
import { GridTabs } from './components/GridTabs'
import { MenuButton, MenuDrawer, type View } from './components/MenuDrawer'
import { NightSky } from './components/NightSky'
import { NowPlaying } from './components/NowPlaying'
import { SoundControls } from './components/SoundControls'
import { SettingsScreen } from './components/SettingsScreen'
import { SoundGrid } from './components/SoundGrid'
import { TimerPicker } from './components/TimerPicker'
import { Toast, type ToastMessage } from './components/Toast'
import { useEngine } from './hooks/useEngine'
import { useNow } from './hooks/useNow'
import { greeting } from './lib/format'
import { useTheme } from './lib/theme'

const TAB_KEY = 'lullaboo:tab'

function loadTab(): Tab {
  try {
    return localStorage.getItem(TAB_KEY) === 'song' ? 'song' : 'sound'
  } catch {
    return 'sound'
  }
}

const SETTINGS_HASH = '#settings'
const viewFromUrl = (): View => (location.hash === SETTINGS_HASH ? 'settings' : 'home')

/**
 * Screens: the main screen and Settings (#settings). Opening Settings adds a
 * history entry, so the phone's back button returns to the main screen.
 */
function useView() {
  const [view, setView] = useState<View>(viewFromUrl)
  const homeScroll = useRef(0)

  useEffect(() => {
    const onPop = () => setView(viewFromUrl())
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Settings opens at the top; the main screen comes back where it was.
  useEffect(() => {
    window.scrollTo(0, view === 'home' ? homeScroll.current : 0)
  }, [view])

  const navigate = useCallback((to: View) => {
    if (to === viewFromUrl()) return
    if (to === 'settings') {
      homeScroll.current = window.scrollY
      history.pushState({ lullaboo: 'settings' }, '', SETTINGS_HASH)
      setView('settings')
    } else if ((history.state as { lullaboo?: string } | null)?.lullaboo === 'settings') {
      history.back() // popstate switches the view
    } else {
      // Opened straight on #settings: there's no entry to go back to.
      history.replaceState(null, '', location.pathname + location.search)
      setView('home')
    }
  }, [])

  return [view, navigate] as const
}

export default function App() {
  const [theme, setTheme] = useTheme()
  const [view, navigate] = useView()
  const [menuOpen, setMenuOpen] = useState(false)
  const closeMenu = useCallback(() => setMenuOpen(false), [])
  const menuButton = <MenuButton open={menuOpen} onClick={() => setMenuOpen(true)} />

  const [toast, setToast] = useState<ToastMessage | null>(null)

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

  /** Autostart toggled on the main screen: explain what just changed. */
  const toggleAutostartWithToast = (on: boolean) => {
    engine.setAutostart(on)
    const name = state.lastSoundId ? SOUNDS_BY_ID[state.lastSoundId].name : null
    const minutes = AUTOSTART_AFTER_MS / 60_000
    setToast({
      id: Date.now(),
      Icon: on ? AlarmClockCheck : AlarmClockOff,
      title: on ? 'Autostart is on' : 'Autostart is off',
      body: on
        ? name
          ? `${name} will start by itself when you open Lullaboo after ${minutes}+ minutes away.`
          : `Play any sound once — it will then start by itself when you open Lullaboo after ${minutes}+ minutes away.`
        : 'Lullaboo will stay quiet when opened. Tap a sound to start it.',
    })
  }

  return (
    <>
      <NightSky tint={activeSound?.colors ?? null} dimmed={state.status === 'fading'} theme={theme} />
      <MenuDrawer
        open={menuOpen}
        view={view}
        onClose={closeMenu}
        onNavigate={(to) => {
          setMenuOpen(false)
          navigate(to)
        }}
      />

      <main className="relative mx-auto flex min-h-dvh w-full max-w-md flex-col gap-4 px-4 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] sm:max-w-lg">
        {view === 'settings' && (
          <SettingsScreen
            theme={theme}
            onThemeChange={setTheme}
            autostart={state.autostart}
            lastSoundId={state.lastSoundId}
            onAutostartChange={(on) => engine.setAutostart(on)}
            onBack={() => navigate('home')}
            menuButton={menuButton}
          />
        )}

        {/* Kept mounted (hidden) while in Settings so it keeps its state. */}
        <div hidden={view !== 'home'} className="flex flex-1 flex-col gap-4">
          <header className="animate-fade-in flex items-start justify-between gap-3 px-1 pt-2 pb-1">
            <div className="min-w-0">
              <p className="flex items-center gap-1.5 text-xs font-bold tracking-[0.2em] text-accent/80 uppercase">
                <Sparkles className="h-3.5 w-3.5" strokeWidth={2.4} />
                {greeting()}
              </p>
              <h1 className="text-gradient mt-1 text-[2.6rem] leading-none font-black tracking-tight">Lullaboo</h1>
              <p className="mt-1.5 text-sm font-semibold text-ink/50">Sweet dreams, little one</p>
            </div>
            {menuButton}
          </header>

          <NowPlaying
            state={state}
            now={now}
            onFadeOut={() => engine.fadeOut()}
            onStopNow={() => engine.stopNow()}
            onPlay={() => engine.replay()}
            onAutostartChange={toggleAutostartWithToast}
            onToggleFavorite={(id) => engine.toggleFavorite(id)}
          />

          <GridTabs value={tab} onChange={setTab} playingIn={activeSound ? kindOf(activeSound) : null} />
          <SoundGrid
            key={tab} // fresh grid (collapsed, entrance animation) per tab
            kind={tab}
            state={state}
            activeSound={activeSound}
            onSelect={(id) => engine.toggle(id)}
          />

          <TimerPicker value={state.timerMinutes} onChange={(m) => engine.setTimerMinutes(m)} />
          <SoundControls
            sound={controlled}
            playing={Boolean(activeSound)}
            previewing={state.previewing}
            onInteractStart={() => engine.unlock()}
            values={controlled ? tweaksFor(state.tweaks, controlled.id) : [0, 0]}
            onChange={(index, value) => controlled && engine.setTweak(controlled.id, index, value)}
            onReset={() => controlled && engine.resetTweaks(controlled.id)}
          />

          <footer className="mt-auto pt-2 text-center text-[11px] font-semibold text-ink/30">
            Works offline · Sounds are generated on your device
          </footer>
        </div>
      </main>

      <Toast message={toast} />
    </>
  )
}
