import { Menu, MoonStar, Settings, X, type LucideIcon } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'

export type View = 'home' | 'settings'

const noAutostart = { [NO_AUTOSTART_ATTR]: '' }

/** Round hamburger button that opens the menu. */
export function MenuButton({ open, onClick }: { open: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label="Open menu"
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="app-menu"
      {...noAutostart}
      className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/85 transition-all duration-300 hover:text-ink active:scale-90"
    >
      <Menu className="h-5 w-5" strokeWidth={2.6} />
    </button>
  )
}

interface Props {
  open: boolean
  view: View
  onClose: () => void
  onNavigate: (view: View) => void
}

const ITEMS: { view: View; label: string; hint: string; Icon: LucideIcon }[] = [
  { view: 'home', label: 'Sleep sounds', hint: 'Sounds, lullabies & timer', Icon: MoonStar },
  { view: 'settings', label: 'Settings', hint: 'Theme and appearance', Icon: Settings },
]

/** Slide-in menu from the right, over a dimmed backdrop. */
export function MenuDrawer({ open, view, onClose, onNavigate }: Props) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const opener = document.activeElement as HTMLElement | null
    panelRef.current?.querySelector<HTMLElement>('[aria-current="page"], button')?.focus()
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.removeEventListener('keydown', onKey)
      opener?.focus()
    }
  }, [open, onClose])

  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} {...noAutostart} inert={!open}>
      <div
        className={`absolute inset-0 bg-black/45 backdrop-blur-[2px] transition-opacity duration-300 ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
        onClick={onClose}
      />
      <div
        ref={panelRef}
        id="app-menu"
        role="dialog"
        aria-modal="true"
        aria-label="Menu"
        className={`glass absolute inset-y-0 right-0 flex w-[min(20rem,85vw)] flex-col gap-2 rounded-l-[2rem] px-4 pt-[max(1.75rem,env(safe-area-inset-top))] pb-[max(1.5rem,env(safe-area-inset-bottom))] transition-transform duration-300 ease-out ${
          open ? 'translate-x-0' : 'translate-x-full'
        }`}
        // The glass is translucent; give the panel a solid base so the page doesn't show through.
        style={{ backgroundColor: 'var(--color-canvas)' }}
      >
        <div className="mb-3 flex items-center justify-between pt-2 pl-2">
          <span className="text-gradient text-2xl font-black tracking-tight">Lullaboo</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close menu"
            className="grid h-11 w-11 place-items-center rounded-full bg-ink/[0.07] text-ink/85 transition-all duration-300 hover:bg-ink/[0.12] active:scale-90"
          >
            <X className="h-5 w-5" strokeWidth={2.6} />
          </button>
        </div>

        <nav className="flex flex-col gap-2">
          {ITEMS.map(({ view: target, label, hint, Icon }) => {
            const current = target === view
            return (
              <button
                key={target}
                type="button"
                aria-current={current ? 'page' : undefined}
                onClick={() => onNavigate(target)}
                className={`flex items-center gap-3 rounded-2xl p-3 text-left transition-all duration-300 active:scale-[0.98] ${
                  current ? 'bg-ink/[0.1]' : 'hover:bg-ink/[0.06]'
                }`}
              >
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-pink-200 via-violet-200 to-sky-200">
                  <Icon className="h-5 w-5 text-night-900" strokeWidth={2.4} />
                </span>
                <span className="min-w-0">
                  <span className="block font-extrabold text-ink">{label}</span>
                  <span className="block text-xs font-semibold text-ink/55">{hint}</span>
                </span>
              </button>
            )
          })}
        </nav>

        <p className="mt-auto px-2 text-[11px] font-semibold text-ink/40">
          Works offline · Sounds are generated on your device
        </p>
      </div>
    </div>
  )
}
