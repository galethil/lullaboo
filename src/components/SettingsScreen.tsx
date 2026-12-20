import { ArrowLeft, Check, Contrast, Moon, Palette, Sun, type LucideIcon } from 'lucide-react'
import type { ReactNode } from 'react'
import { NO_AUTOSTART_ATTR } from '../audio/autostart'
import type { Theme } from '../lib/theme'

interface Props {
  theme: Theme
  onThemeChange: (theme: Theme) => void
  onBack: () => void
  /** The hamburger button, shown at the top right like on the main screen. */
  menuButton: ReactNode
}

interface ThemeOption {
  id: Theme
  label: string
  hint: string
  Icon: LucideIcon
  /** Mini preview: background, card, text. */
  preview: [string, string, string]
}

const OPTIONS: ThemeOption[] = [
  {
    id: 'night',
    label: 'Night',
    hint: 'Soft, dreamy colours on a starry sky',
    Icon: Moon,
    preview: ['linear-gradient(160deg, #1f1660, #07041c)', 'rgb(255 255 255 / 0.14)', '#fff'],
  },
  {
    id: 'contrast',
    label: 'High contrast',
    hint: 'Black background, bright text and outlines',
    Icon: Contrast,
    preview: ['#000', '#0b0b10', '#fff'],
  },
  {
    id: 'light',
    label: 'Light',
    hint: 'Light background with dark text',
    Icon: Sun,
    preview: ['linear-gradient(160deg, #fff7ed, #eef2ff)', 'rgb(255 255 255 / 0.9)', '#1e1b4b'],
  },
]

export function SettingsScreen({ theme, onThemeChange, onBack, menuButton }: Props) {
  return (
    <div className="animate-fade-in flex flex-col gap-4" {...{ [NO_AUTOSTART_ATTR]: '' }}>
      <header className="flex items-center gap-3 px-1 pt-2 pb-1">
        <button
          type="button"
          onClick={onBack}
          aria-label="Back to sleep sounds"
          className="glass grid h-11 w-11 shrink-0 place-items-center rounded-full text-ink/85 transition-all duration-300 hover:text-ink active:scale-90"
        >
          <ArrowLeft className="h-5 w-5" strokeWidth={2.6} />
        </button>
        <h1 className="text-gradient flex-1 text-[2rem] leading-none font-black tracking-tight">Settings</h1>
        {menuButton}
      </header>

      <section className="glass rounded-[2rem] p-5" aria-labelledby="theme-heading">
        <h2 id="theme-heading" className="mb-1 flex items-center gap-2 text-[15px] font-extrabold">
          <span className="grid h-7 w-7 place-items-center rounded-full bg-gradient-to-br from-violet-200 to-pink-200">
            <Palette className="h-3.5 w-3.5 text-night-900" strokeWidth={2.6} />
          </span>
          Theme
        </h2>
        <p className="mb-4 text-xs font-semibold text-ink/50">Choose how Lullaboo looks. Saved on this device.</p>

        <div role="radiogroup" aria-labelledby="theme-heading" className="flex flex-col gap-2.5">
          {OPTIONS.map(({ id, label, hint, Icon, preview: [bg, card, text] }) => {
            const selected = id === theme
            return (
              <button
                key={id}
                type="button"
                role="radio"
                aria-checked={selected}
                onClick={() => onThemeChange(id)}
                className={`flex items-center gap-3.5 rounded-2xl border p-3 text-left transition-all duration-300 active:scale-[0.98] ${
                  selected ? 'border-ink/40 bg-ink/[0.08]' : 'border-ink/10 hover:bg-ink/[0.05]'
                }`}
              >
                {/* Mini preview of the theme */}
                <span
                  aria-hidden
                  className="relative flex h-14 w-[4.5rem] shrink-0 flex-col justify-end gap-1 overflow-hidden rounded-xl p-1.5 ring-1 ring-black/10"
                  style={{ background: bg }}
                >
                  <Icon className="absolute top-1.5 right-1.5 h-3.5 w-3.5" style={{ color: text }} strokeWidth={2.6} />
                  <span className="block rounded-md p-1" style={{ background: card }}>
                    <span className="block h-1 w-8 rounded-full" style={{ background: text }} />
                    <span className="mt-1 block h-1 w-5 rounded-full opacity-50" style={{ background: text }} />
                  </span>
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block font-extrabold text-ink">{label}</span>
                  <span className="block text-xs leading-snug font-semibold text-ink/55">{hint}</span>
                </span>
                <span
                  aria-hidden
                  className={`grid h-6 w-6 shrink-0 place-items-center rounded-full border transition-all duration-300 ${
                    selected
                      ? 'border-transparent bg-gradient-to-br from-pink-200 to-sky-200'
                      : 'border-ink/30'
                  }`}
                >
                  <Check
                    className={`h-3.5 w-3.5 text-night-900 transition-all duration-300 ${
                      selected ? 'scale-100 opacity-100' : 'scale-50 opacity-0'
                    }`}
                    strokeWidth={3.5}
                  />
                </span>
              </button>
            )
          })}
        </div>
      </section>
    </div>
  )
}
