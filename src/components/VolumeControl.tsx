import { Volume1, Volume2, VolumeX } from 'lucide-react'
import type { CSSProperties } from 'react'

interface Props {
  value: number
  onChange: (v: number) => void
}

export function VolumeControl({ value, onChange }: Props) {
  const Icon = value === 0 ? VolumeX : value < 0.5 ? Volume1 : Volume2
  return (
    <section className="glass flex items-center gap-4 rounded-[2rem] px-5 py-4">
      <Icon className="h-5 w-5 shrink-0 text-violet-200" strokeWidth={2.4} />
      <input
        type="range"
        min={0}
        max={1}
        step={0.01}
        value={value}
        aria-label="Volume"
        onChange={(e) => onChange(Number(e.target.value))}
        className="range w-full"
        style={{ '--val': `${value * 100}%` } as CSSProperties}
      />
      <span className="w-9 shrink-0 text-right text-sm font-extrabold text-white/60 tabular-nums">
        {Math.round(value * 100)}
      </span>
    </section>
  )
}
