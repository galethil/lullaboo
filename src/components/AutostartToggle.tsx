import { Check } from 'lucide-react'
import { AUTOSTART_AFTER_MS, NO_AUTOSTART_ATTR } from '../audio/autostart'
import { SOUNDS_BY_ID, type SoundId } from '../audio/sounds'

interface Props {
  checked: boolean
  lastSoundId: SoundId | null
  onChange: (checked: boolean) => void
}

/** Compact "Autostart on startup" checkbox, sized to sit in a label row. */
export function AutostartToggle({ checked, lastSoundId, onChange }: Props) {
  const minutes = AUTOSTART_AFTER_MS / 60_000
  const hint = lastSoundId
    ? `Plays ${SOUNDS_BY_ID[lastSoundId].name} when the app is opened after ${minutes}+ min away`
    : 'Play any sound once to set what autostarts'

  return (
    <label
      {...{ [NO_AUTOSTART_ATTR]: '' }}
      title={`Autostart on startup — ${hint}`}
      className="-my-1.5 -mr-1.5 flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full py-1.5 pr-1.5 pl-2 text-[11px] font-bold tracking-[0.12em] text-white/55 uppercase transition-colors hover:bg-white/[0.06] hover:text-white/80"
    >
      <input
        type="checkbox"
        checked={checked}
        aria-label="Autostart on startup"
        aria-description={hint}
        onChange={(e) => onChange(e.target.checked)}
        className="peer sr-only"
      />
      <span className="peer-checked:text-pink-100">Autostart</span>
      <span
        aria-hidden
        className="grid h-4 w-4 place-items-center rounded-[5px] border border-white/30 bg-white/5 transition-all duration-300 peer-checked:border-transparent peer-checked:bg-gradient-to-br peer-checked:from-pink-200 peer-checked:to-sky-200 peer-checked:shadow-[0_0_10px_-2px_rgba(249,168,212,0.8)] peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300 peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100"
      >
        <Check className="h-3 w-3 scale-50 text-night-900 opacity-0 transition-all duration-300" strokeWidth={3.5} />
      </span>
    </label>
  )
}
