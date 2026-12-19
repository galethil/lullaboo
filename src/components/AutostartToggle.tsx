import { Check } from 'lucide-react'
import { AUTOSTART_AFTER_MS, NO_AUTOSTART_ATTR } from '../audio/autostart'
import { SOUNDS_BY_ID, type SoundId } from '../audio/sounds'

interface Props {
  checked: boolean
  lastSoundId: SoundId | null
  onChange: (checked: boolean) => void
}

export function AutostartToggle({ checked, lastSoundId, onChange }: Props) {
  const minutes = AUTOSTART_AFTER_MS / 60_000
  const hint = !checked
    ? null
    : lastSoundId
      ? `Plays ${SOUNDS_BY_ID[lastSoundId].name} when opened after ${minutes}+ min away`
      : 'Play any sound once to set what autostarts'

  return (
    <div {...{ [NO_AUTOSTART_ATTR]: '' }} className="mt-3.5">
      <label className="glass inline-flex cursor-pointer items-center gap-2.5 rounded-full py-2 pr-4 pl-2.5 text-sm font-bold text-white/85 transition-colors hover:bg-white/10">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onChange(e.target.checked)}
          className="peer sr-only"
        />
        <span
          aria-hidden
          className="grid h-5 w-5 place-items-center rounded-[7px] border border-white/30 bg-white/5 transition-all duration-300 peer-checked:border-transparent peer-checked:bg-gradient-to-br peer-checked:from-pink-200 peer-checked:to-sky-200 peer-checked:shadow-[0_0_14px_-2px_rgba(249,168,212,0.8)] peer-focus-visible:ring-2 peer-focus-visible:ring-violet-300 peer-checked:[&>svg]:scale-100 peer-checked:[&>svg]:opacity-100"
        >
          <Check className="h-3.5 w-3.5 scale-50 text-night-900 opacity-0 transition-all duration-300" strokeWidth={3.5} />
        </span>
        Autostart on startup
      </label>
      {hint && <p className="animate-fade-in mt-1.5 pl-3 text-[11px] font-semibold text-white/40">{hint}</p>}
    </div>
  )
}
